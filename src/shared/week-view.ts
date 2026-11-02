// What the Timesheet page says and steps by, for a range and a date.

import {
  addDays,
  addMonths,
  isoDate,
  parseIsoDate,
  startOfMonth,
  startOfWeekOn,
  type CalendarRange,
} from './calendar';
import type { Worklog, WorklogDraft } from './data/models';
import { formatDay } from './format';

const dayMonth = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});
const monthYear = new Intl.DateTimeFormat(undefined, {
  month: 'long',
  year: 'numeric',
});

/** `October 2026`, `Week of 5 Oct`, or the day. */
export function weekTitle(
  range: CalendarRange,
  date: string,
  weekStartsOn: number,
) {
  if (range === 'month') return monthYear.format(parseIsoDate(date));
  if (range === 'week') {
    return `Week of ${dayMonth.format(parseIsoDate(startOfWeekOn(date, weekStartsOn)))}`;
  }
  return formatDay(parseIsoDate(date));
}

/** The stepper's two buttons, by what they step. */
export const STEP_LABELS: Record<CalendarRange, [string, string]> = {
  day: ['Previous day', 'Next day'],
  week: ['Previous week', 'Next week'],
  month: ['Previous month', 'Next month'],
};

/** The date one step on or back: a month, a week or a day. */
export function stepDate(
  range: CalendarRange,
  date: string,
  direction: 1 | -1,
) {
  if (range === 'month') return addMonths(date, direction);
  return addDays(date, direction * (range === 'week' ? 7 : 1));
}

/** What a day or week grid is drawing: a new one scrolls afresh. */
export function gridKey(
  range: CalendarRange,
  date: string,
  weekStartsOn: number,
  stacked: boolean,
) {
  const shown = range === 'week' ? startOfWeekOn(date, weekStartsOn) : date;
  return `${range}:${shown}:${stacked}`;
}

/** The day an entry is on. */
export const entryDay = (entry: Worklog | WorklogDraft) =>
  isoDate(new Date(entry.startedAt));

/** The drafts on these days. */
export const draftsOn = (
  drafts: readonly WorklogDraft[],
  days: readonly string[],
) => drafts.filter((draft) => days.includes(entryDay(draft)));

/** The issues of these entries, once each. */
export const entryIssues = (entries: readonly (Worklog | WorklogDraft)[]) => [
  ...new Set(entries.flatMap((w) => (w.issueKey ? [w.issueKey] : []))),
];

const monthName = new Intl.DateTimeFormat(undefined, { month: 'long' });

/** The Timesheet summary's heading: the period in view, by name if current. */
export function weekSummaryHeading(
  range: CalendarRange,
  date: string,
  today: string,
  weekStartsOn: number,
) {
  if (range === 'month') {
    return startOfMonth(today) === startOfMonth(date)
      ? 'This month'
      : monthName.format(parseIsoDate(date));
  }
  if (range === 'week') {
    return startOfWeekOn(today, weekStartsOn) ===
      startOfWeekOn(date, weekStartsOn)
      ? 'This week'
      : 'Week';
  }
  return date === today ? 'Today' : formatDay(parseIsoDate(date));
}
