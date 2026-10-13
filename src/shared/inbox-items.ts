// Pure helpers over Needs me items: a day rule's day, grouping per the
// display options, and an issue's events folded into runs.

import {
  INBOX_GROUPS,
  type InboxEvent,
  type InboxGroup,
  type InboxItem,
} from './data/inbox';
import { GROUP_TITLES } from './inbox-text';
import { epicTone, type EpicTone } from './workflow';

/** A day rule's day: the check's, else the subject at the end of the id. */
export function itemDay(item: InboxItem) {
  if (item.check?.day) return item.check.day;
  const subject = item.id.slice(item.id.lastIndexOf(':') + 1);
  return /^\d{4}-\d{2}-\d{2}$/.test(subject) ? subject : undefined;
}

/** One group of items: by type (`group`), by epic (`swatch`), or all. */
export interface InboxItemGroup {
  id: string;
  title: string;
  group?: InboxGroup;
  swatch?: EpicTone | 'none';
  items: InboxItem[];
}

/** Groups the visible items per the display grouping, in a stable order. */
export function groupInboxItems(
  items: InboxItem[],
  grouping: string,
): InboxItemGroup[] {
  if (grouping === 'none') return [{ id: 'all', title: 'Newest first', items }];
  if (grouping === 'epic') {
    const byEpic = new Map<
      string,
      {
        id: string;
        title: string;
        swatch: EpicTone | 'none';
        items: InboxItem[];
      }
    >();
    for (const item of items) {
      const epic = item.issue?.epic;
      const id = epic ? `epic:${epic.key}` : 'epic:none';
      const group = byEpic.get(id) ?? {
        id,
        title: epic ? epic.summary || epic.key : 'No epic',
        swatch: epic ? epicTone(epic.key) : ('none' as const),
        items: [],
      };
      group.items.push(item);
      byEpic.set(id, group);
    }
    return [...byEpic.values()].sort(
      (a, b) =>
        Number(a.id === 'epic:none') - Number(b.id === 'epic:none') ||
        b.items.length - a.items.length,
    );
  }
  return INBOX_GROUPS.map((group) => ({
    id: `type:${group}`,
    title: GROUP_TITLES[group],
    group,
    items: items.filter((item) => item.group === group),
  })).filter((group) => group.items.length > 0);
}

/**
 * "What happened" in runs: each Needs me event on its own, consecutive hidden
 * ones folded together. A run never spans the first unread event, so the New
 * divider always sits between runs.
 */
export type EventRun =
  | { kind: 'event'; index: number }
  | { kind: 'hidden'; id: string; indexes: number[] };

export function eventRuns(
  events: InboxEvent[],
  unreadFrom: number,
): EventRun[] {
  const runs: EventRun[] = [];
  events.forEach((event, index) => {
    if (event.level !== 'hidden') {
      runs.push({ kind: 'event', index });
      return;
    }
    const last = runs[runs.length - 1];
    if (last?.kind === 'hidden' && index !== unreadFrom) {
      last.indexes.push(index);
    } else {
      runs.push({ kind: 'hidden', id: event.id, indexes: [index] });
    }
  });
  return runs;
}
