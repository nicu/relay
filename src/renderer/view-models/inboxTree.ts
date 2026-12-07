// The Inbox page's list as a tree, and the props its rows, its toggle and
// the palette take from an item.

import type { ClearedItem, InboxItem } from '../../shared/data/inbox';
import { statusView } from '../../shared/workflow';
import type { EpicTone } from '../../shared/workflow';
import type { TreeNode } from '../../shared/tree';
import { isIssueKey } from '../../shared/issue-key';
import type { IconName, SegmentedOption } from '../primitives';
import { groupItems, itemKind, itemRow } from './inboxItem';
import { issueTypeView, type IssueTypeView } from './issueRow';

/** One row of Inbox's tree. */
export type InboxRow =
  | {
      kind: 'group';
      id: string;
      title: string;
      count: number;
      icon?: IconName;
      swatch?: EpicTone | 'none';
      /** Grouped by issue: its key leads the header, as Activity's do. */
      issueKey?: string;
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
            issueKey: group.issueKey,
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
    // Where its issue is now, as every row draws a status.
    status: item.issue ? statusView(item.issue.status) : undefined,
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
    label: unread ? 'Mark as read' : 'Mark as unread',
  }) as const;

/** One item cleared today: `label` is an issue key, or `Worklog`. */
export interface ClearedView {
  id: string;
  label: string;
  /** `label`, when it is an issue's key. */
  issueKey?: string;
  type?: IssueTypeView;
  text: string;
}

/** Cleared today's rows. */
export const clearedViews = (cleared: readonly ClearedItem[]): ClearedView[] =>
  cleared.map((item) => ({
    ...item,
    issueKey: isIssueKey(item.label) ? item.label : undefined,
    type: issueTypeView(item.type),
  }));

export type InboxFilter = 'all' | 'unread';

/** Inbox's switch: every item, or the unread ones. */
export const INBOX_FILTERS: SegmentedOption<InboxFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
];
