// A month grid's header and day labels, the same on the Timesheet's month
// and an issue view's calendar.

import { addDays, parseIsoDate } from '../../shared/calendar';
import { formatDayMonth } from '../../shared/format';

const weekdayName = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

/** The grid's weekday names, from its first day (`2026-11-02`): `Mon` … `Sun`. */
export function monthWeekdays(firstDay: string): string[] {
  return Array.from({ length: 7 }, (_, index) =>
    weekdayName.format(parseIsoDate(addDays(firstDay, index))),
  );
}

/** A day's cell label: its date, and on the 1st its month too (`1 Dec`). */
export function monthDayLabel(day: Date): string {
  return day.getDate() === 1 ? formatDayMonth(day) : String(day.getDate());
}
