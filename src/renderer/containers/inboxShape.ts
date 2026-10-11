// How inbox items look: the icon and colour for why each is there, and the
// row's text. Shared by the inbox list and its detail panel.

import type {
  InboxEvent,
  InboxGroup,
  InboxItem,
} from '../../shared/data/inbox';
import { formatAge } from '../../shared/format';
import {
  checkText,
  eventActor,
  eventText,
  GROUP_TITLES,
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
  const tone = item.ask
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

/** What the row says: the ask, the headline event, the check, or the rule. */
function rowText(item: InboxItem) {
  if (item.ask) return item.ask.text;
  if (item.headline) return eventText(item.headline, item.issue?.type);
  if (item.check) return checkText(item.check);
  return item.rule ? item.rule.reason || item.rule.name : '';
}

/** A day rule's day: the check's, else the subject at the end of the id. */
export function itemDay(item: InboxItem) {
  if (item.check?.day) return item.check.day;
  const subject = item.id.slice(item.id.lastIndexOf(':') + 1);
  return /^\d{4}-\d{2}-\d{2}$/.test(subject) ? subject : undefined;
}

/** The row's two lines and age. */
export function itemRow(item: InboxItem, now: number) {
  const shown = item.events.filter((event) => event.level !== 'hidden');
  const extra = shown.length - 1;
  const day = itemDay(item);
  return {
    issueKey: item.issue?.key ?? 'Worklog',
    title: item.issue?.summary ?? (day ? weekdayTitle(day) : ''),
    actor: item.headline && !item.ask ? eventActor(item.headline) : undefined,
    text: rowText(item),
    age: formatAge(item.at, now),
    more: !item.ask && extra > 0 ? `+${extra}` : undefined,
  };
}

const dayTitle = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

function weekdayTitle(day: string) {
  const [year, month, date] = day.split('-').map(Number);
  return dayTitle.format(new Date(year, month - 1, date));
}
