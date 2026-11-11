import type { ReactNode, Ref } from 'react';
import type { InboxEvent, InboxItem } from '../../shared/data/inbox';
import { itemAsk, itemReason } from '../../shared/inbox-notes';
import { statusView } from '../../shared/workflow';
import { useMutation } from '../data/useMutation';
import { runCommand } from '../hooks/useCommands';
import type { MenuEntry } from '../hooks/useContextMenu';
import { useChangeSetReview } from '../hooks/useChangeSetReview';
import { useInboxCursor } from '../hooks/useInboxCursor';
import { useInboxItemActions } from '../hooks/useInboxItemActions';
import { useInboxShortcuts } from '../hooks/useInboxShortcuts';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useIssueTools } from '../hooks/useIssueTools';
import type { McpRequestDecision } from '../hooks/useMcpRequestDecision';
import { useNow } from '../hooks/useNow';
import { InboxDetailHeaderPresenter } from '../presenters/InboxDetailHeaderPresenter';
import { ChangeSetReviewPresenter } from '../presenters/ChangeSetReviewPresenter';
import { IssueReasonPresenter } from '../presenters/IssueReasonPresenter';
import { McpRequestPresenter } from '../presenters/McpRequestPresenter';
import { requestView } from '../view-models/inboxDetail';
import { readToggleView } from '../view-models/inboxTree';
import { itemRow } from '../view-models/inboxItem';
import { cleanIpcError } from '../lib/ipcError';
import { CaptureContainer } from './CaptureContainer';
import { IssuePanelContainer } from './IssuePanelContainer';
import { StandupContainer } from './StandupContainer';

/** One Inbox item in the right panel: what happened, and what to do. */
export function InboxItemDetailContainer({
  item,
  decision,
  sideSwitch,
  snoozeRef,
}: {
  item: InboxItem;
  decision: McpRequestDecision;
  /** First in the item's header: the side panel's `Issue | ✦ Assistant`. */
  sideSwitch?: ReactNode;
  /** Wraps the Snooze button; its menu opens under it. */
  snoozeRef: Ref<HTMLSpanElement>;
}) {
  const now = useNow();
  const [cursor] = useInboxCursor();
  const linkFor = useIssueLinks();
  const shortcuts = useInboxShortcuts();
  const markUnread = useMutation('inboxMarkUnread');
  // The item's issue's Log time, Copy link and way out, after the triage.
  const tools = useIssueTools(item.issue?.key ?? '');
  // A change set proposed for review: its rows, ticks and edits.
  const review = useChangeSetReview(item.changeSet);
  const actions = useInboxItemActions(item, decision, review ?? undefined);

  const { issue, request } = item;
  const row = itemRow(item, now);
  const requestError = request && decision.errorOf(request.id);
  const reason = itemReason(item);

  // Atop an Activity change's menu: what Inbox can do from that change.
  const eventMenu = (event: InboxEvent): MenuEntry[] => [
    {
      label: 'Mark unread from here',
      run: () => void markUnread.run({ ids: [item.id], from: event.at }),
    },
    {
      label: 'Hide changes like this…',
      run: () => void runCommand('rules.fromEvent', { itemId: item.id, event }),
    },
  ];

  // Keyed by item so each one opens scrolled to the top.
  return (
    <IssuePanelContainer
      key={item.id}
      view="needs-me"
      issueKey={issue?.key}
      issue={issue}
      focusEvent={item.headline}
      title={row.title}
      header={
        <InboxDetailHeaderPresenter
          sideSwitch={sideSwitch}
          issueKey={row.issueKey}
          type={row.type}
          status={issue ? statusView(issue.status) : undefined}
          keyLink={issue ? linkFor(issue.key) : undefined}
          actions={{
            read: readToggleView(item.unread),
            onToggleRead: () => void runCommand('inbox.toggleRead', undefined),
            onSnooze: () => void runCommand('inbox.snooze', undefined),
            onDone: () => void runCommand('inbox.done', undefined),
            onDismiss: () => void runCommand('inbox.dismiss', undefined),
            onHideLikeThis:
              issue && item.events.length > 0
                ? () => void runCommand('rules.fromEvent', { itemId: item.id })
                : undefined,
            shortcuts,
          }}
          {...(issue ? tools : {})}
          snoozeRef={snoozeRef}
          snoozeOpen={cursor.snoozeMenu}
        />
      }
      eventMenu={eventMenu}
      reason={
        <>
          <IssueReasonPresenter
            reason={
              reason && {
                text: reason.text,
                onEdit: reason.ruleId
                  ? () => void runCommand('rules.edit', { id: reason.ruleId })
                  : undefined,
              }
            }
            ask={itemAsk(item)}
            extra={
              request ? (
                <McpRequestPresenter
                  {...requestView(request)}
                  detailsOpen={decision.detailsOpen(request.id)}
                  onToggleDetails={() => decision.toggleDetails(request.id)}
                  error={requestError && cleanIpcError(requestError)}
                />
              ) : item.capture ? (
                <CaptureContainer id={item.capture.id} />
              ) : (
                review && (
                  <ChangeSetReviewPresenter
                    rows={review.rows}
                    rejected={review.rejected}
                    onToggle={review.toggle}
                    onEdit={review.edit}
                    error={review.error}
                  />
                )
              )
            }
            actions={actions}
          />
          {item.check?.rule === 'standup' && item.check.day && (
            // A standup rule's item: the day's notes; a line peeks its issue.
            <StandupContainer date={item.check.day} />
          )}
        </>
      }
    />
  );
}
