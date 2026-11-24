// The Inbox page's list as a tree, and the props its rows, its toggle and
// the palette take from an item.

import type { ClearedItem, InboxItem } from '../../shared/data/inbox';
import type { EpicTone } from '../../shared/workflow';
import type { TreeNode } from '../../shared/tree';
import type { ClearedView } from '../presenters/InboxEmptyPresenter';
import type { IconName, SegmentedOption } from '../primitives';
import { groupItems, itemKind, itemRow } from './inboxItem';
import { issueTypeView } from './issueRow';

/** One row of Inbox's tree. */
export type InboxRow =
  | {
      kind: 'group';
      id: string;
      title: string;
      count: number;
      icon?: IconName;
      swatch?: EpicTone | 'none';
    }
  | { kind: 'item'; item: InboxItem }
  | { kind: 'snoozed'; item: InboxItem };

const itemNode = (item: InboxItem): TreeNode<InboxRow> => ({
  key: item.id,
  item: { kind: 'item', item },
});

/** The list: flat, or in groups, then Snoozed when it's shown and has any. */
export function inboxTree(
  items: InboxItem[],
  groups: ReturnType<typeof groupItems>,
  grouping: string,
  snoozed: readonly InboxItem[],
): TreeNode<InboxRow>[] {
  const nodes: TreeNode<InboxRow>[] =
    grouping === 'none'
      ? items.map(itemNode)
      : groups.map((group) => ({
          key: group.id,
          item: {
            kind: 'group',
            id: group.id,
            title: group.title,
            count: group.items.length,
            icon: 'icon' in group ? group.icon : undefined,
            swatch: 'swatch' in group ? group.swatch : undefined,
          },
          children: group.items.map(itemNode),
        }));
  if (snoozed.length > 0) {
    nodes.push({
      key: 'snoozed',
      item: {
        kind: 'group',
        id: 'snoozed',
        title: 'Snoozed',
        count: snoozed.length,
        icon: 'clock',
      },
      children: snoozed.map((item) => ({
        key: `snoozed:${item.id}`,
        item: { kind: 'snoozed', item },
      })),
    });
  }
  return nodes;
}

/** An item's row, from its data alone. */
export function inboxRowView(item: InboxItem, now: number) {
  const { icon, tone } = itemKind(item);
  const row = itemRow(item, now);
  return {
    ...row,
    icon,
    tone,
    unread: item.unread,
    titleVariant: item.unread ? 'entryTitleUnread' : 'entryTitle',
    selectLabel: `Select ${row.issueKey}`,
  } as const;
}

/** The read toggle offers the other state. */
export const readToggleView = (unread: boolean) =>
  ({
    icon: unread ? 'dot-hollow' : 'dot-filled',
    label: unread ? 'Mark read' : 'Mark unread',
  }) as const;

/** Cleared today's rows. */
export const clearedViews = (cleared: readonly ClearedItem[]): ClearedView[] =>
  cleared.map((item) => ({ ...item, type: issueTypeView(item.type) }));

export type InboxFilter = 'all' | 'unread';

/** Inbox's switch: every item, or the unread ones. */
export const INBOX_FILTERS: SegmentedOption<InboxFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
];
