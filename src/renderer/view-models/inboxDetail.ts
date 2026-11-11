// The Inbox panel's item: its own actions, its snooze conditions and its MCP
// request, as presenters and menus take them.

import type {
  InboxItem,
  InboxReview,
  SnoozeCondition,
} from '../../shared/data/inbox';
import {
  conditionId,
  requestArgsJson,
  snoozeConditions,
} from '../../shared/inbox-notes';
import { changesCount } from '../../shared/change-sets/text';
import { replacedLabel, snoozeText } from '../../shared/inbox-text';
import { requestRules } from '../../shared/rules/normalize';
import { ruleSentence } from '../../shared/rules/text';
import type { ReasonAction } from '../presenters/IssueReasonPresenter';
import type { SnoozeOption } from './snoozeMenu';

/** What an item's buttons do. */
export interface ItemHandlers {
  /** A model is set up, so a draft's conversation can open. */
  assistantOn: boolean;
  approveRequest: (id: string) => void;
  denyRequest: (id: string) => void;
  approveAsk: (id: string, key: string | undefined) => void;
  openConversation: (review: InboxReview) => void;
  done: () => void;
  logTime: (day: string | undefined) => void;
  openWeek: () => void;
  /** A standup item's day on the Activity page (`standup.show`). */
  showStandup: (day: string) => void;
  /** A standup item's notes on the clipboard (`standup.copy`). */
  copyStandup: (day: string) => void;
  /** A capture's comment on its linked issue (`capture.comment`). */
  commentOn: (key: string) => void;
  /** A capture's own commands, on the open item (they choose what they need). */
  captureCommand: (id: CaptureItemCommand) => void;
  /** A change set's review: how many operations are ticked, and its two buttons. */
  changeSet?: { chosen: number; apply: () => void; dismiss: () => void };
}

/** What a capture's buttons run (docs/plans/capture.md). */
export type CaptureItemCommand =
  | 'capture.extract'
  | 'capture.commentOnIssue'
  | 'capture.linkToIssue'
  | 'capture.draftIssue'
  | 'capture.addToKnowledge';

/**
 * The item's own actions, for asks, requests and checks. Commenting and
 * changing status live in the composer.
 */
export function itemActions(
  item: InboxItem,
  handlers: ItemHandlers,
): ReasonAction[] {
  if (item.request) {
    const { id } = item.request;
    return [
      { label: 'Approve', onClick: () => handlers.approveRequest(id) },
      { label: 'Deny', onClick: () => handlers.denyRequest(id) },
    ];
  }
  if (item.changeSet) {
    const review = handlers.changeSet;
    if (!review) return [];
    return [
      {
        label: `Apply ${changesCount(review.chosen)}`,
        disabled: review.chosen === 0,
        onClick: review.apply,
      },
      { label: 'Dismiss', onClick: review.dismiss },
    ];
  }
  const done = { label: 'Done', shortcut: 'E', onClick: handlers.done };
  if (item.capture) {
    const linked = item.capture.issueKey;
    const saved = item.capture.saved;
    return [
      {
        label: 'Extract…',
        onClick: () => handlers.captureCommand('capture.extract'),
      },
      linked
        ? {
            label: `Comment on ${linked}`,
            onClick: () => handlers.commentOn(linked),
          }
        : {
            label: 'Comment on issue…',
            onClick: () => handlers.captureCommand('capture.commentOnIssue'),
          },
      {
        label: 'New issue draft',
        onClick: () => handlers.captureCommand('capture.draftIssue'),
      },
      {
        label: linked ? 'Link to another issue…' : 'Link to issue…',
        onClick: () => handlers.captureCommand('capture.linkToIssue'),
      },
      {
        label: saved ? 'Saved to knowledge' : 'Save to knowledge',
        disabled: saved,
        onClick: () => handlers.captureCommand('capture.addToKnowledge'),
      },
      done,
    ];
  }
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
      { label: 'Open in Activity', onClick: () => handlers.showStandup(day) },
      done,
    ];
  }
  if (item.check?.rule === 'underLogged') {
    const { day } = item.check;
    return [
      { label: 'Log time…', onClick: () => handlers.logTime(day) },
      { label: 'Open Week', onClick: handlers.openWeek },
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

/** What an MCP request's panel shows of it. */
export const requestView = (request: NonNullable<InboxItem['request']>) => ({
  clientLabel: request.clientLabel,
  tool: request.tool,
  summary: request.summary,
  replaces: (request.replaces ?? []).map(replacedLabel),
  rules: requestRules(request.args).map((rule) => ({
    name: rule.name,
    tokens: ruleSentence(rule),
  })),
  argsJson: requestArgsJson(request.args),
});
