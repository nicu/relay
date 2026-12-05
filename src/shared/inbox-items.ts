// Pure helpers over Inbox items: a day rule's day, and grouping per the
// display options.

import { INBOX_GROUPS, type InboxGroup, type InboxItem } from './data/inbox';
import { GROUP_TITLES } from './inbox-text';
import { epicTone, type EpicTone } from './workflow';

/** Whether any of these items is unread. */
export const anyUnread = (
  items: readonly InboxItem[],
  ids: readonly string[],
) => items.some((item) => ids.includes(item.id) && item.unread);

/** One group of items: by type (`group`), by epic (`swatch`), by issue (`issueKey`), or all. */
export interface InboxItemGroup {
  id: string;
  title: string;
  group?: InboxGroup;
  swatch?: EpicTone | 'none';
  issueKey?: string;
  items: InboxItem[];
}

/**
 * Group ids by issue: `about:` and the key, never `issue:` and the key, which
 * is the id of the issue's own item (one row each in the same tree).
 */
const NO_ISSUE = 'about:none';

/**
 * One group per issue, its items in the list's order (newest first): those
 * holding an ask first, then by their newest item; items about no issue
 * last.
 */
function groupByIssue(items: readonly InboxItem[]): InboxItemGroup[] {
  const byIssue = new Map<string, InboxItemGroup & { asks: boolean }>();
  for (const item of items) {
    const key = item.issue?.key;
    const id = key ? `about:${key}` : NO_ISSUE;
    const group = byIssue.get(id) ?? {
      id,
      title: key ? item.issue?.summary || key : 'Not about an issue',
      ...(key ? { issueKey: key } : {}),
      items: [],
      asks: false,
    };
    group.items.push(item);
    group.asks ||= item.group === 'ask';
    byIssue.set(id, group);
  }
  return [...byIssue.values()]
    .map((group, order) => ({ group, order }))
    .sort(
      (a, b) =>
        Number(a.group.id === NO_ISSUE) - Number(b.group.id === NO_ISSUE) ||
        Number(b.group.asks) - Number(a.group.asks) ||
        a.order - b.order,
    )
    .map(({ group: { asks: _asks, ...group } }) => group);
}

/** Groups the visible items per the display grouping, in a stable order. */
export function groupInboxItems(
  items: InboxItem[],
  grouping: string,
): InboxItemGroup[] {
  if (grouping === 'none') return [{ id: 'all', title: 'Newest first', items }];
  if (grouping === 'issue') return groupByIssue(items);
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
