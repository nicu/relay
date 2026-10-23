import { useState } from 'react';
import type { Activity, ActivitySignal } from '../../shared/activity';
import { formatClock } from '../../shared/format';
import { isoDate } from '../../shared/calendar';
import { useActivityWeeks } from '../data/useActivity';
import { useActivityCursor } from '../hooks/useActivityCursor';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { runCommand } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { usePersistentState } from '../hooks/usePersistentState';
import { useTokenPx } from '../hooks/useTokenPx';
import { ActivityBucketPresenter } from '../presenters/ActivityBucketPresenter';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { Text } from '../primitives';
import { SignalRowPresenter } from '../presenters/SignalRowPresenter';
import {
  bucketSignals,
  bucketTitle,
  KINDS,
  laneTone,
  withoutKey,
} from '../view/activityShape';
import { VirtualTreeContainer, type TreeNode } from './VirtualTreeContainer';

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** The key of the group of commits that name no issue. */
const NO_ISSUE = '';

type BucketNode =
  | { kind: 'issue'; key: string; summary: string; count: number }
  | { kind: 'signal'; signal: ActivitySignal; issueKey: string | null };

/** Signals by issue, the busiest first; commits naming none last. */
function rootsOf(
  activity: Activity,
  signals: ActivitySignal[],
): TreeNode<BucketNode>[] {
  const byKey = new Map<string, ActivitySignal[]>();
  for (const signal of signals) {
    const key = signal.issueKey ?? NO_ISSUE;
    byKey.set(key, [...(byKey.get(key) ?? []), signal]);
  }
  return [...byKey]
    .sort(
      ([a, x], [b, y]) =>
        Number(a === NO_ISSUE) - Number(b === NO_ISSUE) || y.length - x.length,
    )
    .map(([key, list]) => ({
      key: `issue:${key}`,
      item: {
        kind: 'issue',
        key,
        summary: key ? (activity.summaries[key] ?? '') : 'No issue',
        count: list.length,
      },
      children: list.map((signal) => ({
        key: signal.id,
        item: { kind: 'signal', signal, issueKey: key || null },
      })),
    }));
}

/**
 * Opens a signal: a commit on its remote; a Jira change in the side panel
 * at it, a worklog on its issue's Worklogs tab.
 */
function open(signal: ActivitySignal) {
  const { commit, issueKey } = signal;
  if (commit)
    void runCommand('activity.openCommit', {
      repo: commit.repo,
      sha: commit.sha,
    });
  else if (issueKey)
    void runCommand('panel.showEvent', {
      key: issueKey,
      at: signal.at,
      ...(signal.kind === 'worklog'
        ? { tab: 'worklogs' as const }
        : { id: signal.id }),
    });
}

/**
 * The shown day's signals on the Activity page, or the picked half hour's,
 * as a tree by issue: arrows move, → ← fold an issue (kept folded), Enter
 * or a double-click opens a signal.
 */
export function ActivityBucketContainer() {
  const [cursor] = useActivityCursor();
  const { weekStartsOn, timeFormat } = useCalendarPrefs();
  const today = isoDate(new Date(useNow()));
  const view = useActivityWeeks(cursor.day, today, weekStartsOn);
  const rowHeight = useTokenPx('--list-row-h');
  const headerHeight = useTokenPx('--group-header-h');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'relay.activity.collapsed',
    [],
  );
  const activity = view.data;
  const bucket = cursor.picked ?? { lane: 'all', day: cursor.day, slot: null };
  const signals = activity ? bucketSignals(activity, bucket, view.window) : [];
  const roots = activity ? rootsOf(activity, signals) : [];
  const expanded = new Set(
    roots.map((root) => root.key).filter((key) => !collapsed.includes(key)),
  );
  if (!activity) return null;

  const time = (at: number) => formatClock(new Date(at), timeFormat);
  const jira = signals.filter((s) => s.source === 'jira').length;
  const byId = new Map(signals.map((s) => [s.id, s]));
  return (
    <ActivityBucketPresenter
      heading={bucketTitle(bucket, view.window)}
      count={[
        plural(jira, 'Jira event', 'Jira events'),
        plural(signals.length - jira, 'commit', 'commits'),
      ].join(' · ')}
      list={
        roots.length > 0 && (
          <VirtualTreeContainer<BucketNode>
            roots={roots}
            expanded={expanded}
            onExpandedChange={(next) =>
              setCollapsed([
                // Folded on other days stay folded.
                ...collapsed.filter(
                  (key) => !roots.some((root) => root.key === key),
                ),
                ...roots.filter((r) => !next.has(r.key)).map((r) => r.key),
              ])
            }
            rowSize={(node) =>
              node.kind === 'issue' ? headerHeight : rowHeight
            }
            isSelectable={(node) => node.kind === 'signal'}
            getLabel={(node) =>
              node.kind === 'issue'
                ? `${node.key} ${node.summary}`
                : node.signal.label
            }
            vimKeys
            multiple={false}
            label="Signals"
            selection={selected}
            onSelectionChange={setSelected}
            onActivate={([id]) => {
              const signal = byId.get(id);
              if (signal) open(signal);
            }}
            renderItem={(node, state) =>
              node.kind === 'issue' ? (
                <GroupHeaderPresenter
                  lead={
                    node.key ? (
                      <Text variant="issueKey">{node.key}</Text>
                    ) : undefined
                  }
                  title={node.summary}
                  count={node.count}
                  expanded={state.expanded}
                  focused={state.focused}
                />
              ) : (
                <SignalRowPresenter
                  icon={KINDS[node.signal.kind].icon}
                  tone={laneTone(activity, node.signal)}
                  label={
                    node.issueKey && node.signal.commit
                      ? withoutKey(node.signal.label, node.issueKey)
                      : node.signal.label
                  }
                  meta={
                    node.signal.commit
                      ? `${time(node.signal.at)} · ${node.signal.commit.sha.slice(0, 7)}`
                      : time(node.signal.at)
                  }
                  title={
                    node.signal.commit
                      ? 'Open Commit in Browser  ↵'
                      : 'Show in Side Panel  ↵'
                  }
                  focused={state.focused}
                  selected={state.selected}
                />
              )
            }
          />
        )
      }
    />
  );
}
