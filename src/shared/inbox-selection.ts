// What Inbox's actions act on, and where the open item goes as rows leave.
// Selection works like Linear's: the open item and the ticked set are
// separate (docs/ui-structure.md).

import type { InboxItem } from './data/inbox';
import { plural } from './format';
import { itemTitle } from './inbox-text';
import { issuesPaletteSelection } from './palette';

/** What inbox commands act on: the ticked rows, else the open item. */
export const inboxTargets = (picked: string[], current: string | null) =>
  picked.length > 0 ? picked : current ? [current] : [];

/** A row's menu acts on all that's ticked if it's one of several, else on it. */
export function rowTargets(
  id: string,
  ticked: ReadonlySet<string>,
  picked: string[],
) {
  const many = ticked.has(id) && picked.length > 1;
  return { many, ids: many ? picked : [id] };
}

/**
 * After items leave, the one that took their place; the open one if it
 * stayed. `order` is the list before they left.
 */
export function openAfterLeaving(
  order: readonly string[],
  current: string | null,
  gone: readonly string[],
) {
  if (current && !gone.includes(current)) return current;
  const firstGone = Math.min(
    ...gone.map((id) => order.indexOf(id)).filter((i) => i >= 0),
  );
  const rest = order.filter((id) => !gone.includes(id));
  return (
    rest[
      Math.min(Number.isFinite(firstGone) ? firstGone : 0, rest.length - 1)
    ] ?? null
  );
}

/**
 * The ticked set as a Shift+arrow run moves: the run's last range goes (so
 * reversing unticks it) and its new one comes.
 */
export function extendRun(
  picked: ReadonlySet<string>,
  lastRange: readonly string[],
  range: readonly string[],
): ReadonlySet<string> {
  const base = new Set(picked);
  for (const id of lastRange) base.delete(id);
  return new Set([...base, ...range]);
}

/** The items' issue keys, in the order of `ids`; a check has none. */
export function issueKeysOf(items: readonly InboxItem[], ids: string[]) {
  return ids
    .map((id) => items.find((item) => item.id === id))
    .map((item) => item?.issue?.key)
    .filter((key): key is string => !!key);
}

/** The items with these ids, in that order; one that's gone is skipped. */
export function itemsOf(items: readonly InboxItem[], ids: (string | null)[]) {
  return ids
    .map((id) => items.find((item) => item.id === id))
    .filter((item): item is InboxItem => !!item);
}

/**
 * An item is still open only while the list shows it, so the panel never
 * shows one the list doesn't. No open item is fine too.
 */
export function isShownItem(
  current: string | null,
  items: readonly InboxItem[],
  snoozed: readonly InboxItem[],
) {
  return (
    current === null ||
    items.some((item) => item.id === current) ||
    snoozed.some((item) => item.id === current)
  );
}

/** A snooze menu's title: one issue by key, else how many. */
export const snoozeTitle = (count: number, key?: string) =>
  count === 1 && key
    ? `Snooze ${key} until`
    : `Snooze ${plural(count, 'item')} until`;

/** The panel's menu is about more than its item: ticked rows are what snoozes. */
export const snoozesOthers = (picked: ReadonlySet<string>, itemId: string) =>
  picked.size > 1 || (picked.size === 1 && !picked.has(itemId));

/**
 * The items' visible order, by id: for ranges, ⌘A, and moving on after an
 * item leaves. A folded group's items aren't in it, unless nothing groups.
 */
export const inboxOrder = (
  groups: readonly { id: string; items: readonly { id: string }[] }[],
  grouping: string,
  collapsed: readonly string[],
) =>
  groups
    .filter((group) => grouping === 'none' || !collapsed.includes(group.id))
    .flatMap((group) => group.items.map((item) => item.id));

/**
 * What the command palette acts on: the same items inbox commands do, and
 * issue commands too while every one has an issue.
 */
export const inboxPaletteSelection = (items: readonly InboxItem[]) =>
  issuesPaletteSelection(
    items.map((item) => ({
      key: item.issue?.key,
      type: item.issue?.type,
      title: itemTitle(item),
    })),
    {
      kinds: items.every((item) => item.issue)
        ? ['inboxItem', 'issue']
        : ['inboxItem'],
    },
  );
