import { slotWindow, type Activity } from '../../shared/activity';
import { addDays, isoDate, startOfWeekOn } from '../../shared/calendar';
import { useDataQuery, type ReadResult } from './useDataQuery';

/** Weeks the Activity page shows, the selected day's last. */
export const ACTIVITY_WEEKS = 13;

/** The user's signals from `from` up to `to` (YYYY-MM-DD, `to` not included). */
export function useActivity(from: string, to: string): ReadResult<Activity> {
  return useDataQuery('activity', { from, to });
}

/**
 * The signals of the `ACTIVITY_WEEKS` weeks up to today's, with those weeks'
 * first days and the half hours `day`'s lanes span. The weeks stay put while
 * `day` is among them (picking a day never moves the grid); a day before
 * them makes its week the last.
 */
export function useActivityWeeks(
  day: string,
  today: string,
  weekStartsOn: number,
) {
  const span = (ACTIVITY_WEEKS - 1) * 7;
  const thisWeek = startOfWeekOn(today, weekStartsOn);
  const last =
    day < addDays(thisWeek, -span)
      ? startOfWeekOn(day, weekStartsOn)
      : thisWeek;
  const weeks = Array.from({ length: ACTIVITY_WEEKS }, (_, index) =>
    addDays(last, (index - ACTIVITY_WEEKS + 1) * 7),
  );
  const result = useActivity(weeks[0], addDays(last, 7));
  const onDay = (result.data?.signals ?? []).filter(
    (s) => isoDate(new Date(s.at)) === day,
  );
  return { ...result, weeks, window: slotWindow(onDay) };
}
