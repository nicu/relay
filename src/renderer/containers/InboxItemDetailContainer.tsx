import type { Ref } from 'react';
import { commandEntry } from '../view-models/commandEntry';
import type { InboxEvent, InboxItem } from '../../shared/data/inbox';
import { itemAsk, itemReason } from '../../shared/inbox-notes';
import { runCommand } from '../hooks/useCommands';
import type { MenuEntry } from '../hooks/useContextMenu';
import { useInboxCursor } from '../hooks/useInboxCursor';
import { useInboxItemActions } from '../hooks/useInboxItemActions';
import { useInboxShortcuts } from '../hooks/useInboxShortcuts';
import { useNow } from '../hooks/useNow';
import { InboxTriagePresenter } from '../presenters/InboxTriagePresenter';
import { IssueReasonPresenter } from '../presenters/IssueReasonPresenter';
import { readToggleView } from '../view-models/inboxTree';
import { itemRow } from '../view-models/inboxItem';
import { IssuePanelContainer } from './IssuePanelContainer';
import { InboxStandupContainer } from './InboxStandupContainer';

/** One Inbox item in the right panel: what happened, and what to do. */
export function InboxItemDetailContainer({
  item,
  snoozeRef,
}: {
  item: InboxItem;
  /** Wraps the Snooze button; its menu opens under it. */
  snoozeRef: Ref<HTMLSpanElement>;
}) {
  const now = useNow();
  const [cursor] = useInboxCursor();
  const shortcuts = useInboxShortcuts();
  const actions = useInboxItemActions(item);

  const { issue } = item;
  const row = itemRow(item, now);
  const reason = itemReason(item);

  // Atop an Activity change's menu: what Inbox can do from that change.
  const eventMenu = (event: InboxEvent): MenuEntry[] => [
    commandEntry(
      'inbox.markUnreadFrom',
      () =>
        void runCommand('inbox.markUnreadFrom', {
          id: item.id,
          from: event.at,
        }),
      { label: 'Mark unread from here' },
    ),
    commandEntry(
      'rules.fromEvent',
      () => void runCommand('rules.fromEvent', { itemId: item.id, event }),
    ),
  ];

  // Keyed by item so each one opens scrolled to the top.
  return (
    <IssuePanelContainer
      key={item.id}
      size="peek"
      issueKey={issue?.key}
      issue={issue}
      focusEvent={item.headline}
      title={row.title}
      // Inbox's slots in the one issue view: its triage first in the
      // header, and why it's here over the description.
      // Called, not mounted: the header folds each of its buttons.
      triage={InboxTriagePresenter({
        actions: {
          read: readToggleView(item.unread),
          onToggleRead: () =>
            void runCommand('inbox.toggleReadSelected', undefined),
          onSnooze: () => void runCommand('inbox.snoozeSelected', undefined),
          onDone: () => void runCommand('inbox.doneSelected', undefined),
          onDismiss: () => void runCommand('inbox.dismissSelected', undefined),
          onHideLikeThis:
            issue && item.events.length > 0
              ? () => void runCommand('rules.fromEvent', { itemId: item.id })
              : undefined,
          shortcuts,
        },
        snoozeRef,
        snoozeOpen: cursor.snoozeMenu,
      })}
      eventMenu={eventMenu}
      reason={
        <>
          <IssueReasonPresenter
            reason={
              reason && {
                text: reason.text,
                onEdit: reason.ruleId
                  ? () =>
                      void runCommand('automation.edit', {
                        kind: 'rule',
                        id: reason.ruleId,
                      })
                  : undefined,
              }
            }
            ask={itemAsk(item)}
            actions={actions}
          />
          {item.check?.rule === 'standup' && item.check.day && (
            // A standup rule's item: the day's notes; a line peeks its issue.
            <InboxStandupContainer date={item.check.day} />
          )}
        </>
      }
    />
  );
}
