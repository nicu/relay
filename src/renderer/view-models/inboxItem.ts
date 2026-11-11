// How inbox items look: the icon and colour for why each is there, the
// row's text, and groups with their icons. Shared by the inbox list and its
// detail panel.

import type { InboxGroup, InboxItem } from '../../shared/data/inbox';
import { SOURCE_LABELS } from '../../shared/capture';
import { formatAge } from '../../shared/format';
import { groupInboxItems } from '../../shared/inbox-items';
import { issueTypeView } from './issueRow';
import {
  eventActor,
  GROUP_TITLES,
  itemText,
  itemTitle,
} from '../../shared/inbox-text';
import type { IconName, IconTone } from '../primitives';

export const GROUP_ICONS: Record<InboxGroup, IconName> = {
  ask: 'check-circle',
  capture: 'capture',
  status: 'status-change',
  comment: 'comment',
  assign: 'person',
  link: 'link',
  field: 'sliders',
  check: 'circle-check-big',
};

/** Icon, colour and label for why an item is in the inbox. */
export function itemKind(item: InboxItem): {
  label: string;
  icon: IconName;
  tone: IconTone;
} {
  // Every reason is grey: colour stays for the issue's own identity (type,
  // epic) so the row doesn't carry two competing colour codes.
  const tone: IconTone = 'faint';
  return {
    label: GROUP_TITLES[item.group],
    // An Assistant draft to review: the Assistant's own icon.
    icon: item.ask?.review ? 'sparkle' : GROUP_ICONS[item.group],
    tone,
  };
}

/** What stands in a row's key column. */
function rowKey(item: InboxItem, general: boolean, summary: boolean) {
  if (item.request) return 'MCP';
  if (item.capture && !item.issue) return SOURCE_LABELS[item.capture.source];
  if (item.changeSet && !item.issue) return 'Changes';
  if (general) return 'Assistant';
  if (summary) return 'Summary';
  if (item.check?.rule === 'standup') return 'Standup';
  return item.issue?.key ?? 'Worklog';
}

/** The row's two lines and age. */
export function itemRow(item: InboxItem, now: number) {
  // A general conversation's draft: no issue, the Assistant's.
  const general = !!item.ask?.review && !item.issue;
  // A summary rule's item: its issues, under the rule's name.
  const summary = item.check?.rule === 'summary';
  return {
    issueKey: rowKey(item, general, summary),
    type:
      item.request ||
        general ||
        (item.capture && !item.issue) ||
        (item.changeSet && !item.issue)
        ? undefined
        : issueTypeView(item.issue?.type),
    title: itemTitle(item),
    actor: item.headline && !item.ask ? eventActor(item.headline) : undefined,
    text: itemText(item),
    age: formatAge(item.at, now),
  };
}

/** Groups the visible items per the display grouping; type groups get their icon. */
export function groupItems(items: InboxItem[], grouping: string) {
  return groupInboxItems(items, grouping).map(({ group, ...rest }) =>
    group ? { ...rest, icon: GROUP_ICONS[group] } : rest,
  );
}
