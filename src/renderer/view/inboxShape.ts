// How inbox items look: the icon and colour for why each is there, the
// row's text, and groups with their icons. Shared by the inbox list and its
// detail panel.

import { parseIsoDate } from '../../shared/calendar';
import type { InboxGroup, InboxItem } from '../../shared/data/inbox';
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
  mail: 'mail',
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
    icon: item.ask?.review
      ? 'sparkle'
      : item.ask?.proposal
        ? 'mail'
        : GROUP_ICONS[item.group],
    tone,
  };
}

/** The row's two lines and age. */
export function itemRow(item: InboxItem, now: number) {
  const day = itemDay(item);
  const review = item.ask?.review;
  // A general conversation's draft: no issue, the Assistant's.
  const general = !!review && !item.issue;
  // A summary rule's item: its issues, under the rule's name.
  const summary = item.check?.rule === 'summary';
  // A mail's proposal with no issue (a Link to a component): the thread's.
  const proposal = !item.issue ? item.ask?.proposal : undefined;
  return {
    issueKey: item.request
      ? 'MCP'
      : item.mail || proposal
        ? 'Mail'
        : general
          ? 'Assistant'
          : summary
            ? 'Summary'
            : (item.issue?.key ?? 'Worklog'),
    type:
      item.request || item.mail || proposal || general
        ? undefined
        : issueTypeView(item.issue?.type),
    title:
      item.request?.summary ??
      item.mail?.subject ??
      item.issue?.summary ??
      proposal?.subject ??
      (general
        ? (review.title ?? review.issueKey ?? 'Assistant')
        : undefined) ??
      (summary ? item.rule?.name : undefined) ??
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
