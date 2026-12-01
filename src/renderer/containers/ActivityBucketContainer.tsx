import {
  ACTIVITY_NOUNS,
  bucketSignals,
  type ActivityBucket,
  rootsOf,
  type BucketNode,
} from '../../shared/activity';
import { counted, formatClock } from '../../shared/format';
import { isoDate } from '../../shared/calendar';
import { withoutKey } from '../../shared/issue-key';
import { bindingLabel } from '../../shared/keymap';
import { useActivityWeeks } from '../data/useActivity';
import { useActivityCursor } from '../hooks/useActivityCursor';
import { useActivitySignals } from '../hooks/useActivitySignals';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { openActivitySignal } from '../hooks/openActivitySignal';
import { useViewFolds } from '../hooks/useListFilter';
import { useTokenPx } from '../hooks/useTokenPx';
import { ActivityBucketPresenter } from '../presenters/ActivityBucketPresenter';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { IssueKeyPresenter } from '../presenters/IssueKeyPresenter';
import { SignalRowPresenter } from '../presenters/SignalRowPresenter';
import {
  bucketTitle,
  KIND_ICONS,
  laneTone,
} from '../view-models/activityHeatmap';
import { VirtualTreeContainer } from './VirtualTreeContainer';

/**
 * The shown day's signals on the Activity page, or the picked half hour's,
 * as a tree by issue: arrows move, → ← fold an issue (kept folded), Enter
 * or a double-click opens a signal; the issue-list keys, row menu and ⌘K
 * act on the row's issue (`useActivitySignals`). Given a `bucket`, that
 * one's instead, and given an `issueKey`, only that issue's (Standup's
 * rail).
 */
export function ActivityBucketContainer({
  bucket: given,
  issueKey,
}: {
  bucket?: ActivityBucket;
  issueKey?: string | null;
} = {}) {
  const [cursor] = useActivityCursor();
  const { weekStartsOn, timeFormat } = useCalendarPrefs();
  const today = isoDate(new Date(useNow()));
  const linkFor = useIssueLinks();
  const { platform } = usePlatform();
  const view = useActivityWeeks(cursor.day, today, weekStartsOn);
  const rowHeight = useTokenPx('--list-row-h');
  const headerHeight = useTokenPx('--group-header-h');
  // Folded issues: the view's, kept by main (store `views`).
  const { folded: collapsed, setFolded: setCollapsed } =
    useViewFolds('activity');
  const activity = view.data;
  const bucket = given ??
    cursor.picked ?? { lane: 'all', day: cursor.day, slot: null };
  const signals = activity
    ? bucketSignals(activity, bucket, view.window).filter(
        (signal) => !issueKey || signal.issueKey === issueKey,
      )
    : [];
  const roots = activity ? rootsOf(activity, signals) : [];
  const list = useActivitySignals(signals);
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
        counted(jira, 'Jira event'),
        counted(signals.length - jira, ...ACTIVITY_NOUNS.commit),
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
            multiple={false}
            label="Signals"
            selection={list.selection}
            onSelectionChange={list.onSelectionChange}
            onKeyDown={list.onKeyDown}
            onItemContextMenu={list.onItemContextMenu}
            onActivate={([id]) => {
              const signal = byId.get(id);
              if (signal) openActivitySignal(signal);
            }}
            renderItem={(node, state) =>
              node.kind === 'issue' ? (
                <GroupHeaderPresenter
                  lead={
                    node.key ? (
                      <IssueKeyPresenter
                        testId="activity-issue-key"
                        issueKey={node.key}
                        keyLink={linkFor(node.key)}
                      />
                    ) : undefined
                  }
                  title={node.summary}
                  count={node.count}
                  expanded={state.expanded}
                  focused={state.focused}
                />
              ) : (
                <SignalRowPresenter
                  icon={KIND_ICONS[node.signal.kind]}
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
                  title={`${
                    node.signal.commit
                      ? 'Open commit in browser'
                      : 'Show in side panel'
                  }  ${bindingLabel('Enter', platform)}`}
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
