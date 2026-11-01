// Pure helpers over Inbox items: a day rule's day, and grouping per the
// display options.

import { INBOX_GROUPS, type InboxGroup, type InboxItem } from './data/inbox';
import { GROUP_TITLES } from './inbox-text';
import { epicTone, type EpicTone } from './workflow';

/** A day rule's day: the check's, else the subject at the end of the id. */
export function itemDay(item: InboxItem) {
  if (item.check?.day) return item.check.day;
  const subject = item.id.slice(item.id.lastIndexOf(':') + 1);
  return /^\d{4}-\d{2}-\d{2}$/.test(subject) ? subject : undefined;
}

/** Whether any of these items is unread. */
export const anyUnread = (
  items: readonly InboxItem[],
  ids: readonly string[],
) => items.some((item) => ids.includes(item.id) && item.unread);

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
