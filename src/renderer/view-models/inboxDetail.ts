// The Inbox panel's item: its own actions and its snooze conditions, as
// presenters and menus take them.

import type {
  InboxItem,
  InboxReview,
  SnoozeCondition,
} from '../../shared/data/inbox';
import { conditionId, snoozeConditions } from '../../shared/inbox-notes';
import { snoozeText } from '../../shared/inbox-text';
import type { SnoozeOption } from './snoozeMenu';

/** What an item's buttons do. */
export interface ItemHandlers {
  /** A model is set up, so a draft's conversation can open. */
  assistantOn: boolean;
  approveAsk: (id: string, key: string | undefined) => void;
  openConversation: (review: InboxReview) => void;
  done: () => void;
  logTime: (day: string | undefined) => void;
  openWeek: () => void;
  /** A standup item's day on the Activity page (`standup.show`). */
  showStandup: (day: string) => void;
  /** A standup item's notes on the clipboard (`standup.copy`). */
  copyStandup: (day: string) => void;
}

/**
 * The item's own actions, for asks and checks. Commenting and
 * changing status live in the composer.
 */
export function itemActions(
  item: InboxItem,
  handlers: ItemHandlers,
): ReasonAction[] {
  const done = { label: 'Done', shortcut: 'E', onClick: handlers.done };
  const review = item.ask?.review;
  if (review) {
    // The draft is in the conversation: review, edit and post it there.
    return [
      // The chat only while a model is set up.
      ...(handlers.assistantOn
        ? [
            {
              label: 'Open conversation',
              onClick: () => handlers.openConversation(review),
            },
          ]
        : []),
      done,
    ];
  }
  if (item.ask) {
    const { id } = item.ask;
    return [
      {
        label: 'Approve',
        onClick: () => handlers.approveAsk(id, item.issue?.key),
      },
      done,
    ];
  }
  if (item.check?.rule === 'standup' && item.check.day) {
    const { day } = item.check;
    return [
      { label: 'Copy', onClick: () => handlers.copyStandup(day) },
      { label: 'Open in My work', onClick: () => handlers.showStandup(day) },
      done,
    ];
  }
  if (item.check?.rule === 'underLogged') {
    const { day } = item.check;
    return [
      { label: 'Log time…', onClick: () => handlers.logTime(day) },
      { label: 'Open week', onClick: handlers.openWeek },
    ];
  }
  return [];
}

/** The conditions one item can wait for, as snooze menu rows. */
export const snoozeConditionOptions = (
  item: InboxItem | undefined,
  pick: (condition: SnoozeCondition) => void,
): SnoozeOption[] =>
  snoozeConditions(item).map((condition) => ({
    id: conditionId(condition),
    label: snoozeText(condition),
    onSelect: () => pick(condition),
  }));

export interface ReasonAction {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  onClick: () => void;
}
