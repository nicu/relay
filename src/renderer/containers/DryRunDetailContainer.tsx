import { Fragment, useState, type ReactNode } from 'react';
import { formatAge } from '../../shared/format';
import { eventActor, eventText } from '../../shared/inbox-text';
import type { PreviewItem } from '../../shared/rules/preview';
import { epicTone, statusKind } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand } from '../hooks/useCommands';
import { menuTriggers, useContextMenu } from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { DryRunJsonPresenter } from '../presenters/DryRunJsonPresenter';
import { DryRunOutcomesPresenter } from '../presenters/DryRunOutcomesPresenter';
import type { DryRunTab } from '../presenters/DryRunTabsPresenter';
import { InboxDetailBodyPresenter } from '../presenters/InboxDetailBodyPresenter';
import { InboxDetailHeaderPresenter } from '../presenters/InboxDetailHeaderPresenter';
import { InboxEventPresenter } from '../presenters/InboxEventPresenter';
import { IssueCommentPresenter } from '../presenters/IssueCommentPresenter';
import { FoldButton } from '../primitives';
import { applies, itemJson, outcomeViews, ruleOf } from './dryRunShape';
import { eventRuns, itemKind, itemRow, type EventRun } from './inboxShape';

const KIND_LABELS = {
  enters: undefined,
  asks: 'Asks first',
  leaves: 'Leaves Needs me',
} as const;

/**
 * The dry run's detail panel: Needs me's header and body for the open item,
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
  const openMenu = useContextMenu();
  // Comments draw as on the issue (Markdown); the event only has plain text.
  const comments = useIssueDetails(preview.item.issue?.key ?? '').data
    ?.comments;
  const [menuFor, setMenuFor] = useState<string | null>(null);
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
  const issueKey = issue?.key ?? 'Worklog';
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

  const eventMenu = (index: number, at?: { x: number; y: number }) => {
    const event = events[index];
    const commentId = event.id.startsWith('c:') ? event.id.slice(2) : null;
    const issueUrl = issue ? linkFor(issue.key).href : '';
    const url =
      commentId && issueUrl
        ? `${issueUrl}?focusedCommentId=${commentId}`
        : issueUrl;
    setMenuFor(event.id);
    void openMenu(
      [
        {
          label: commentId ? 'Open comment in browser' : 'Open in browser',
          enabled: !!url,
          run: () => void runCommand('app.openExternal', { url }),
        },
        {
          label: commentId ? 'Copy link to comment' : 'Copy link',
          enabled: !!url,
          run: () => void runCommand('app.copyText', { text: url }),
        },
      ],
      at,
    ).finally(() => setMenuFor(null));
  };

  const drawEvent = (index: number) => {
    const event = events[index];
    const hidden = event.level === 'hidden';
    const ruleId = event.ruleIds?.[0];
    const note = hidden
      ? ruleId
        ? `Hidden by ${ruleNames[ruleId] ?? 'a rule'}`
        : 'No rule matched'
      : undefined;
    const comment = event.id.startsWith('c:')
      ? comments?.find((c) => c.id === event.id.slice(2))
      : undefined;
    if (comment) {
      return (
        <IssueCommentPresenter
          author={eventActor(event)}
          avatarUrl={event.actor?.avatarUrl}
          verb={eventText(event, issue?.type)}
          time={formatAge(event.at, now)}
          body={comment.body}
          unread={index >= item.unreadFrom}
          dim={hidden}
          note={note}
          menuOpen={menuFor === event.id}
          menuTriggers={menuTriggers((at) => eventMenu(index, at))}
          onMenu={(at) => eventMenu(index, at)}
          linkFor={linkFor}
          onOpenUrl={(url) => void runCommand('app.openExternal', { url })}
        />
      );
    }
    return (
      <InboxEventPresenter
        actor={eventActor(event)}
        avatarUrl={event.actor?.avatarUrl}
        text={eventText(event, issue?.type)}
        time={formatAge(event.at, now)}
        quote={event.body}
        unread={index >= item.unreadFrom}
        dim={hidden}
        note={note}
        menuOpen={menuFor === event.id}
        menuTriggers={menuTriggers((at) => eventMenu(index, at))}
        onMenu={(at) => eventMenu(index, at)}
        linkFor={linkFor}
      />
    );
  };
  const drawRun = (run: EventRun): ReactNode => {
    if (run.kind === 'event') {
      return (
        <Fragment key={events[run.index].id}>{drawEvent(run.index)}</Fragment>
      );
    }
    const open = openRuns.has(run.id);
    const count = run.indexes.length;
    return (
      <Fragment key={run.id}>
        <FoldButton expanded={open} onToggle={() => toggleRun(run.id)}>
          {count} hidden {count === 1 ? 'change' : 'changes'}
        </FoldButton>
        {open &&
          run.indexes.map((index) => (
            <Fragment key={events[index].id}>{drawEvent(index)}</Fragment>
          ))}
      </Fragment>
    );
  };

  const space = 'Space';
  return (
    <DetailPanelLayout
      key={item.id}
      header={
        <InboxDetailHeaderPresenter
          issueKey={issueKey}
          status={
            issue
              ? { kind: statusKind(issue.status), name: issue.status.name }
              : undefined
          }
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
          epic={
            issue?.epic
              ? {
                  name: issue.epic.summary || issue.epic.key,
                  tone: epicTone(issue.epic.key),
                }
              : undefined
          }
          kind={label ? { ...kind, label } : kind}
          rule={
            rule
              ? { text: rule.name, onEdit: () => onEditRule(rule.id) }
              : undefined
          }
          ask={item.ask ? { text: item.ask.text, note: askNote } : undefined}
          events={
            events.length > 0
              ? eventRuns(events, item.unreadFrom).map(drawRun)
              : null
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
  'Applying keeps this ask in Needs me; the Jira change waits for your approval.';
