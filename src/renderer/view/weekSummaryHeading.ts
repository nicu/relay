import {
  parseIsoDate,
  startOfMonth,
  startOfWeekOn,
  type CalendarRange,
} from '../../shared/calendar';
import { formatDay } from '../../shared/format';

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
