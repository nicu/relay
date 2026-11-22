// An issue list as a calendar (the fourth layout beside List, Board and
// Timeline): each issue on its due date, or on every day from its start date
// to its due date; or by another of its dates (`CalendarBy`). Pure: the renderer's grid, its keyboard and its drag all
// decide with these. The days themselves are calendar.ts's.

import {
  addDays,
  isoDate,
  parseIsoDate,
  rangeDaysOn,
  type CalendarRange,
} from './calendar';

/**
 * Whether the app offers the Calendar layout. Hidden (2026-11-06: not useful
 * enough yet): no layout switch, menu, ⌘K row or key reaches it, and a view
 * left on it shows its list. The code, its commands and tests stay; turning
 * this on brings it all back (docs/ui-structure.md › Calendar).
 */
export const CALENDAR_LAYOUT_SHOWN = false;

/**
 * Which of an issue's dates places it on the calendar (a view option,
 * `IssueDisplay.calendarBy`): its due date (from its start date, when it has
 * one), its start date, when it was created or last updated, or its
 * release's day (`releaseDate`, the soonest of its fix versions').
 */
export type CalendarBy = 'due' | 'start' | 'created' | 'updated' | 'release';

export const CALENDAR_BY: { value: CalendarBy; label: string }[] = [
  { value: 'due', label: 'Due Date' },
  { value: 'start', label: 'Start Date' },
  { value: 'created', label: 'Created' },
  { value: 'updated', label: 'Updated' },
  { value: 'release', label: 'Release' },
];

/** What the calendar reads of an issue. */
export interface DatedIssue {
  key: string;
  /** YYYY-MM-DD. */
  dueDate?: string;
  startDate?: string;
  /** Its release's day (YYYY-MM-DD), where the view knows it (`withReleaseDates`). */
  releaseDate?: string;
  /** Epoch milliseconds. */
  createdAt?: number;
  updatedAt?: number;
}

/**
 * The field a drag or ⌥← ⌥→ changes, by what places issues: none for when
 * it was created or updated, which Jira sets.
 */
export function movedField(by: CalendarBy): 'duedate' | 'startDate' | null {
  if (by === 'due') return 'duedate';
  if (by === 'start') return 'startDate';
  return null;
}

/** The day of the field `by` moves (where a drag counts days from). */
export function placedDate(issue: DatedIssue, by: CalendarBy) {
  return by === 'start' ? issue.startDate : issue.dueDate;
}

/**
 * The days an issue covers, by `by`: by due date, from its start date to its
 * due date (its due date alone without a start, or with one after it); else
 * the one day of that date. None without that date.
 */
export function issueSpan(
  issue: DatedIssue,
  by: CalendarBy = 'due',
): { start: string; end: string } | null {
  const one = (day: string | undefined) =>
    day ? { start: day, end: day } : null;
  const time = (at: number | undefined) =>
    one(at === undefined ? undefined : isoDate(new Date(at)));
  if (by === 'start') return one(issue.startDate);
  if (by === 'created') return time(issue.createdAt);
  if (by === 'updated') return time(issue.updatedAt);
  if (by === 'release') return one(issue.releaseDate);
  const end = issue.dueDate;
  if (!end) return null;
  const start =
    issue.startDate && issue.startDate <= end ? issue.startDate : end;
  return { start, end };
}

/** Every day from `start` to `end`, both included. */
function daysFrom(start: string, end: string) {
  const days: string[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) days.push(day);
  return days;
}

/**
 * Each of `days`' issues, in the list's order: an issue on every day of its
 * span the grid shows. Days with none are left out.
 */
export function issuesByDay<T extends DatedIssue>(
  issues: readonly T[],
  days: readonly string[],
  by: CalendarBy = 'due',
): Map<string, T[]> {
  const shown = new Set(days);
  const first = days[0];
  const last = days[days.length - 1];
  const byDay = new Map<string, T[]>();
  if (!first) return byDay;
  for (const issue of issues) {
    const span = issueSpan(issue, by);
    if (!span || span.end < first || span.start > last) continue;
    const from = span.start < first ? first : span.start;
    const to = span.end > last ? last : span.end;
    for (const day of daysFrom(from, to)) {
      if (!shown.has(day)) continue;
      byDay.set(day, [...(byDay.get(day) ?? []), issue]);
    }
  }
  return byDay;
}

/**
 * A day's chips where `capacity` fit: all of them, or one fewer than fit and
 * a "+N" for the rest (the Timesheet's month folds the same way).
 */
export function foldDay<T>(items: readonly T[], capacity: number) {
  const fit = Math.max(1, capacity);
  const shown = items.length <= fit ? items.length : fit - 1;
  return { shown: items.slice(0, shown), more: items.length - shown };
}

/** The days a calendar's grid draws: the week, or the month's whole weeks. */
export function calendarGridDays(
  range: CalendarRange,
  date: string,
  weekStartsOn: number,
) {
  return rangeDaysOn(range, date, weekStartsOn);
}

/**
 * The date a drag gives an issue (its due or start date): moved as far as
 * the day it was dropped on is from the day it was picked up on (a span
 * picked up on its start moves its due date the same days).
 */
export function draggedDate(date: string, from: string, to: string) {
  const days = Math.round(
    (parseIsoDate(to).getTime() - parseIsoDate(from).getTime()) / 86_400_000,
  );
  return addDays(date, days);
}

/** Where the calendar's keyboard cursor is: a day, and a chip on it. */
export interface CalendarCursor {
  day: string;
  /** Which of the day's chips; 0 when it has none. */
  index: number;
}

export type CalendarArrow = 'left' | 'right' | 'up' | 'down';

/**
 * The cursor after an arrow: ← → the day before or after, ↑ ↓ the chip
 * above or below, past the day's first or last the same weekday a week
 * before or after. `count`: how many chips a day shows.
 */
export function moveCalendarCursor(
  cursor: CalendarCursor,
  arrow: CalendarArrow,
  count: (day: string) => number,
): CalendarCursor {
  const clamp = (day: string, index: number) => ({
    day,
    index: Math.max(0, Math.min(index, count(day) - 1)),
  });
  switch (arrow) {
    case 'left':
      return clamp(addDays(cursor.day, -1), cursor.index);
    case 'right':
      return clamp(addDays(cursor.day, 1), cursor.index);
    case 'up':
      if (cursor.index > 0) return { ...cursor, index: cursor.index - 1 };
      return clamp(addDays(cursor.day, -7), count(addDays(cursor.day, -7)) - 1);
    case 'down':
      if (cursor.index < count(cursor.day) - 1)
        return { ...cursor, index: cursor.index + 1 };
      return clamp(addDays(cursor.day, 7), 0);
  }
}
