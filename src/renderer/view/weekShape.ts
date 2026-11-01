// The Timesheet page's calendar days and selection, as its parts take them.

import type { Worklog } from '../../shared/data/models';
import type { CalendarDay } from '../containers/WeekCalendarContainer';
import type { PaletteSelection } from '../hooks/usePaletteContext';
import { dayLabel } from './activityShape';

/** The grid's columns. */
export const calendarDays = (
  dates: readonly string[],
  today: string,
): CalendarDay[] =>
  dates.map((date) => ({ date, label: dayLabel(date), today: date === today }));

/** The palette offers issue commands for the selected worklogs' issues. */
export function worklogPalette(picked: Worklog[]): PaletteSelection | null {
  if (picked.length === 0) return null;
  const [first] = picked;
  return {
    kinds: ['issue'],
    count: picked.length,
    key: first.issueKey,
    type: first.issueType,
    title: first.issueSummary,
    issueKeys: [...new Set(picked.map((w) => w.issueKey))],
  };
}
