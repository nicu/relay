import { useState } from 'react';
import { plural } from '../../shared/format';
import { commentIdOf } from '../../shared/inbox-text';
import type { PreviewItem } from '../../shared/rules/preview';
import { epicView, statusView } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { useActivityMenu } from '../hooks/useActivityMenu';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { DryRunJsonPresenter } from '../presenters/DryRunJsonPresenter';
import { DryRunOutcomesPresenter } from '../presenters/DryRunOutcomesPresenter';
import type { DryRunTab } from '../presenters/DryRunTabsPresenter';
import { InboxDetailBodyPresenter } from '../presenters/InboxDetailBodyPresenter';
import { InboxDetailHeaderPresenter } from '../presenters/InboxDetailHeaderPresenter';
import { FoldButton } from '../primitives';
import { ActivityEntryContainer } from './ActivityEntryContainer';
import { ThreadListContainer, type ThreadRow } from './ThreadListContainer';
import { eventRuns } from '../../shared/inbox-items';
import { applies, ruleOf } from '../../shared/rules/preview';
import { itemJson, outcomeViews } from '../view/dryRunShape';
import { itemKind, itemRow } from '../view/inboxShape';

const KIND_LABELS = {
  enters: undefined,
  asks: 'Asks first',
  leaves: 'Leaves Inbox',
  drafts: 'Would draft',
} as const;

/**
 * The dry run's detail panel: Inbox's header and body for the open item,
 * then why it matched and what it would do; or its JSON.
 */
export function DryRunDetailContainer({
  preview,
  ruleNames,
  now,
  tab,
  included,
  applyDisabled,
  onToggleIncluded,
  onApply,
  onEditRule,
}: {
  preview: PreviewItem;
  ruleNames: Record<string, string>;
  now: number;
  tab: DryRunTab;
  included: boolean;
  /** A run or an apply is in progress, or the data is out of date. */
  applyDisabled: boolean;
  onToggleIncluded: () => void;
  onApply: () => void;
  onEditRule: (id: string) => void;
}) {
  const linkFor = useIssueLinks();
  const activityMenu = useActivityMenu();
  // Comments draw as on the issue (Markdown); the event only has plain text.
  const comments = useIssueDetails(preview.item.issue?.key ?? '').data
    ?.comments;
  // Hidden runs opened in place, by their first event; reset per item.
  const [unfolded, setUnfolded] = useState<{
    id: string;
    runs: ReadonlySet<string>;
  } | null>(null);

  const item = preview.item;
  if (tab === 'json') {
    const json = itemJson(preview);
    return (
      <DryRunJsonPresenter
        json={json}
        onCopy={() => void runCommand('app.copyText', { text: json })}
      />
    );
  }

  const issue = item.issue;
  const issueKey = itemRow(item, now).issueKey;
  const events = item.events;
  const rule = ruleOf(preview);
  const canApply = included && applies(preview) && !applyDisabled;
  const kind = itemKind(item);
  const label = KIND_LABELS[preview.change];

  const openRuns = unfolded?.id === item.id ? unfolded.runs : new Set<string>();
  const toggleRun = (id: string) => {
    const next = new Set(openRuns);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setUnfolded({ id: item.id, runs: next });
  };

  // What happened: a virtual list of the events, hidden runs folded into
  // one row that opens in place.
  const eventRow = (index: number, separated: boolean): ThreadRow => {
    const event = events[index];
    const hidden = event.level === 'hidden';
    const ruleId = event.ruleIds?.[0];
    const commentId = commentIdOf(event);
    const comment = commentId
      ? comments?.find((c) => c.id === commentId)
      : undefined;
    return {
      id: event.id,
      draw: (focused) => (
        <ActivityEntryContainer
          issueKey={issue?.key}
          entry={{ kind: 'event', event, issueType: issue?.type, comment }}
          now={now}
          unread={index >= item.unreadFrom}
          dim={hidden}
          note={
            hidden
              ? ruleId
                ? `Hidden by ${ruleNames[ruleId] ?? 'a rule'}`
                : 'No rule matched'
              : undefined
          }
          focused={focused}
          separated={separated}
        />
      ),
      menu: (at) => void activityMenu(issue?.key, commentId, [], at),
    };
  };
  const rows: ThreadRow[] = [];
  for (const run of eventRuns(events, item.unreadFrom)) {
    const after = rows.at(-1)?.menu !== undefined;
    if (run.kind === 'event') {
      rows.push(eventRow(run.index, after));
      continue;
    }
    const open = openRuns.has(run.id);
    rows.push({
      id: `fold:${run.id}`,
      draw: () => (
        <FoldButton expanded={open} onToggle={() => toggleRun(run.id)}>
          {plural(run.indexes.length, 'hidden change')}
        </FoldButton>
      ),
      activate: () => toggleRun(run.id),
    });
    if (open) {
      run.indexes.forEach((index, at) => rows.push(eventRow(index, at > 0)));
    }
  }

  const space = 'Space';
  return (
    <DetailPanelLayout
      key={item.id}
      header={
        <InboxDetailHeaderPresenter
          issueKey={issueKey}
          type={itemRow(item, now).type}
          status={issue ? statusView(issue.status) : undefined}
          keyLink={issue ? linkFor(issue.key) : undefined}
          tools={[
            {
              icon: included ? 'circle-slash' : 'check',
              label: included ? 'Leave out' : 'Include',
              shortcut: space,
              onClick: onToggleIncluded,
            },
            {
              icon: 'play',
              label: 'Apply to this issue',
              disabled: !canApply,
              onClick: onApply,
            },
            ...(rule
              ? [
                  {
                    icon: 'pencil' as const,
                    label: `Edit rule “${rule.name}”`,
                    onClick: () => onEditRule(rule.id),
                  },
                ]
              : []),
          ]}
          onOpenInJira={
            issue
              ? () => void runCommand('issue.openInBrowser', { key: issue.key })
              : undefined
          }
        />
      }
      body={
        <InboxDetailBodyPresenter
          title={itemRow(item, now).title}
          epic={issue?.epic ? epicView(issue.epic) : undefined}
          kind={label ? { ...kind, label } : kind}
          rule={
            rule
              ? { text: rule.name, onEdit: () => onEditRule(rule.id) }
              : undefined
          }
          ask={
            item.ask
              ? {
                  text: item.ask.text,
                  note: item.ask.review ? draftNote : askNote,
                }
              : undefined
          }
          events={
            events.length > 0 && (
              <ThreadListContainer
                label="What happened"
                rows={rows}
                outerScroll
              />
            )
          }
          extra={<DryRunOutcomesPresenter outcomes={outcomeViews(preview)} />}
          actions={
            included
              ? [
                  {
                    label: `Apply to ${issueKey}`,
                    disabled: !canApply,
                    onClick: onApply,
                  },
                  {
                    label: 'Leave out',
                    shortcut: space,
                    onClick: onToggleIncluded,
                  },
                ]
              : [
                  {
                    label: 'Include',
                    shortcut: space,
                    onClick: onToggleIncluded,
                  },
                ]
          }
        />
      }
    />
  );
}

const askNote =
  'Applying keeps this ask in Inbox; the Jira change waits for your approval.';
const draftNote =
  'A dry run never asks the Assistant, and applying one doesn’t either: a new match drafts this, and its item reads like this once the draft is ready.';
