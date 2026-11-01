// The Inbox page's list as a tree, and the props its rows, its toggle and
// the palette take from an item.

import type { ClearedItem, InboxItem } from '../../shared/data/inbox';
import type { EpicTone } from '../../shared/workflow';
import type { TreeNode } from '../containers/VirtualTreeContainer';
import type { PaletteSelection } from '../hooks/usePaletteContext';
import type { ClearedView } from '../presenters/InboxEmptyPresenter';
import type { IconName } from '../primitives';
import { groupItems, itemKind, itemRow } from './inboxShape';
import { issueTypeView } from './issueShape';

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

/** Visible order: for ranges, ⌘A, and moving on after an item leaves. */
export const inboxOrder = (
  groups: ReturnType<typeof groupItems>,
  grouping: string,
  collapsed: readonly string[],
) =>
  groups
    .filter((group) => grouping === 'none' || !collapsed.includes(group.id))
    .flatMap((group) => group.items.map((item) => item.id));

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

/** What the command palette acts on: the same items inbox commands do. */
export function inboxPalette(
  items: InboxItem[],
  now: number,
): PaletteSelection | null {
  if (items.length === 0) return null;
  const [first] = items;
  return {
    kinds: items.every((item) => item.issue)
      ? ['inboxItem', 'issue']
      : ['inboxItem'],
    count: items.length,
    key: first.issue?.key,
    type: first.issue?.type,
    title: itemRow(first, now).title,
    issueKeys: [...new Set(items.flatMap((item) => item.issue?.key ?? []))],
  };
}

/** Cleared today's rows. */
export const clearedViews = (cleared: readonly ClearedItem[]): ClearedView[] =>
  cleared.map((item) => ({ ...item, type: issueTypeView(item.type) }));
