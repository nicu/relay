// The Timesheet page's calendar days and selection, as its parts take them.

import { parseIsoDate, type CalendarDay } from '../../shared/calendar';
import { formatShortDay } from '../../shared/format';

/** The grid's columns. */
export const calendarDays = (
  dates: readonly string[],
  today: string,
): CalendarDay[] =>
  dates.map((date) => ({
    date,
    label: formatShortDay(parseIsoDate(date)),
    today: date === today,
  }));
