// Why an Inbox item is here and what it asks of you, as sentences, and the
// conditions a snooze can wait for.

import type { InboxActor, InboxItem, SnoozeCondition } from './data/inbox';
import { changeSetNote, changeSetText } from './change-sets/text';
import { CHECK_RULES, requestText } from './inbox-text';

/** "Here because: <reason>"; `ruleId` when the rule can be edited. */
export function itemReason(item: InboxItem) {
  const { rule } = item;
  if (rule) return { text: rule.reason || rule.name, ruleId: rule.id };
  if (item.capture) {
    return {
      text: 'you captured it. It stays until Done; nothing reaches Jira until you comment or publish a draft.',
    };
  }
  return item.check ? { text: CHECK_RULES[item.check.rule] } : undefined;
}

export function requestNote(clientLabel: string) {
  return `An MCP request from ${clientLabel}: nothing changes until you approve it, and you can undo an approval.`;
}

export function reviewNote(error: string | undefined) {
  return error
    ? `The Assistant couldn’t draft it: ${error}`
    : 'A rule asked the Assistant for this draft. Nothing is posted until you post or save it in the conversation; this clears itself then, or when you discard it.';
}

export function askNote(target: string | undefined) {
  const base = 'A rule wants this change: nothing happens until you approve.';
  return target
    ? `${base} This clears itself once the issue reaches ${target}.`
    : base;
}

/** What the item wants, and what happens if you do nothing. */
export function itemAsk(item: InboxItem) {
  if (item.request) {
    return {
      text: requestText(item.request),
      note: requestNote(item.request.clientLabel),
    };
  }
  if (item.changeSet) {
    return {
      text: changeSetText(item.changeSet),
      note: changeSetNote(item.changeSet.source),
    };
  }
  if (!item.ask) return undefined;
  return {
    text: item.ask.text,
    note: item.ask.review
      ? reviewNote(item.ask.review.error)
      : askNote(item.ask.target),
  };
}

/** A request's arguments as shown in its Details; none without any. */
export const requestArgsJson = (args: unknown) =>
  args === undefined
    ? undefined
    : (JSON.stringify(args, null, 2) ?? String(args));

/** Inbox with nothing in it, and how much is snoozed. */
export const inboxEmptyDetail = (snoozedCount: number) =>
  `New status changes, comments and checks will show up here.${
    snoozedCount > 0 ? ` ${snoozedCount} snoozed.` : ''
  }`;

/**
 * What one item can wait for: someone else commenting, then any status
 * change or any change. Only an item driven by events has any.
 */
export function snoozeConditions(item: InboxItem | undefined) {
  if (!item || item.events.length === 0) return [];
  const actors = new Map<string, InboxActor>();
  for (const event of item.events) {
    if (event.actor && !event.self) actors.set(event.actor.id, event.actor);
  }
  const conditions: SnoozeCondition[] = [
    ...[...actors.values()].map((actor) => ({
      kind: 'commentBy' as const,
      actor,
    })),
    { kind: 'statusChange' },
    { kind: 'anyChange' },
  ];
  return conditions;
}

/** A condition's id in a menu. */
export const conditionId = (condition: SnoozeCondition) =>
  condition.kind === 'commentBy' ? `by:${condition.actor.id}` : condition.kind;
