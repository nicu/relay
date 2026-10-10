// How inbox items look: the icon and colour for why each is there, and the
// row's text. Shared by the inbox list and its detail panel.

import type {
  InboxEvent,
  InboxGroup,
  InboxItem,
} from '../../shared/data/inbox';
import { formatAge } from '../../shared/format';
import { checkText, eventText, GROUP_TITLES } from '../../shared/inbox-text';
import type { IconName, IconTone } from '../primitives';

export const GROUP_ICONS: Record<InboxGroup, IconName> = {
  status: 'status-change',
  comment: 'comment',
  assign: 'person',
  link: 'link',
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
  const tone = item.headline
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
  const extra = item.events.length - 1;
  return {
    issueKey: item.issue?.key ?? 'Worklog',
    title:
      item.issue?.summary ??
      (item.check?.day ? weekdayTitle(item.check.day) : ''),
    actor: item.headline?.actor?.name,
    text: item.headline
      ? eventText(item.headline, item.issue?.type)
      : item.check
        ? checkText(item.check)
        : '',
    age: formatAge(item.at, now),
    more: extra > 0 ? `+${extra}` : undefined,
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
