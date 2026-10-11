// How inbox items look: the icon and colour for why each is there, and the
// row's text. Shared by the inbox list and its detail panel.

import {
  INBOX_GROUPS,
  type InboxEvent,
  type InboxGroup,
  type InboxItem,
} from '../../shared/data/inbox';
import { formatAge } from '../../shared/format';
import {
  checkText,
  eventActor,
  eventText,
  GROUP_TITLES,
} from '../../shared/inbox-text';
import { epicTone, type EpicTone } from '../../shared/workflow';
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

/** Groups the visible items per the display grouping, in a stable order. */
export function groupItems(items: InboxItem[], grouping: string) {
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
    icon: GROUP_ICONS[group],
    items: items.filter((item) => item.group === group),
  })).filter((group) => group.items.length > 0);
}

/**
 * "What happened" in runs: each Needs me event on its own, consecutive hidden
 * ones folded together. A run never spans the first unread event, so the New
 * divider always sits between runs.
 */
export type EventRun =
  | { kind: 'event'; index: number }
  | { kind: 'hidden'; id: string; indexes: number[] };

export function eventRuns(
  events: InboxEvent[],
  unreadFrom: number,
): EventRun[] {
  const runs: EventRun[] = [];
  events.forEach((event, index) => {
    if (event.level !== 'hidden') {
      runs.push({ kind: 'event', index });
      return;
    }
    const last = runs[runs.length - 1];
    if (last?.kind === 'hidden' && index !== unreadFrom) {
      last.indexes.push(index);
    } else {
      runs.push({ kind: 'hidden', id: event.id, indexes: [index] });
    }
  });
  return runs;
}
