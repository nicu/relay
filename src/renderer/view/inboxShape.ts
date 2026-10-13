// How inbox items look: the icon and colour for why each is there, the
// row's text, and groups with their icons. Shared by the inbox list and its
// detail panel.

import { parseIsoDate } from '../../shared/calendar';
import type {
  InboxEvent,
  InboxGroup,
  InboxItem,
} from '../../shared/data/inbox';
import {
  formatAge,
  formatClock,
  formatDay,
  type TimeFormat,
} from '../../shared/format';
import { groupInboxItems, itemDay } from '../../shared/inbox-items';
import { issueTypeView } from './issueShape';
import {
  eventActor,
  GROUP_TITLES,
  itemText,
  snoozeText,
} from '../../shared/inbox-text';
import type { IconName, IconTone } from '../primitives';

export const GROUP_ICONS: Record<InboxGroup, IconName> = {
  ask: 'check-circle',
  status: 'status-change',
  comment: 'comment',
  assign: 'person',
  link: 'link',
  field: 'sliders',
  check: 'checklist',
};

/** Colour of a status by its name: failed, changes, review, done, else moving. */
function statusTone(name: string | undefined): IconTone {
  const value = (name ?? '').toLowerCase();
  if (/fail|reject|block/.test(value)) return 'bad';
  if (/changes|reopen|rework/.test(value)) return 'sel';
  if (/review/.test(value)) return 'rev';
  if (/done|closed|resolved|ready|released/.test(value)) return 'ok';
  return 'info';
}

export function eventTone(event: InboxEvent): IconTone {
  switch (event.type) {
    case 'status':
      return statusTone(event.to);
    case 'link':
      return statusTone(event.to) === 'ok' ? 'ok' : 'info';
    default:
      return 'turn';
  }
}

/** Icon, colour and label for why an item is in the inbox. */
export function itemKind(item: InboxItem): {
  label: string;
  icon: IconName;
  tone: IconTone;
} {
  const tone =
    item.ask || item.request
      ? 'rev'
      : item.headline
        ? eventTone(item.headline)
        : item.check?.rule === 'stale'
          ? 'faint'
          : 'info';
  return {
    label: GROUP_TITLES[item.group],
    icon: GROUP_ICONS[item.group],
    tone,
  };
}

/** The row's two lines and age. */
export function itemRow(item: InboxItem, now: number) {
  const day = itemDay(item);
  return {
    issueKey: item.request ? 'MCP' : (item.issue?.key ?? 'Worklog'),
    type: item.request ? undefined : issueTypeView(item.issue?.type),
    title:
      item.request?.summary ??
      item.issue?.summary ??
      (day ? formatDay(parseIsoDate(day)) : ''),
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

/** A snoozed item's "Until …": its condition, else when it wakes. */
export function untilText(item: InboxItem, format: TimeFormat) {
  const snooze = item.snooze;
  if (!snooze) return '';
  if (snooze.condition) return snoozeText(snooze.condition);
  return snooze.until
    ? `Until ${formatClock(snooze.until, format, { weekday: true })}`
    : '';
}
