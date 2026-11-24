import {
  isoDate,
  visibleDaysOn,
  weeksInRangeOn,
  type CalendarRange,
} from '../../shared/calendar';
import type { Worklog, WorklogDraft } from '../../shared/data/models';
import { readOnce } from './client';
import { useDataQueries, useDataQuery, type ReadResult } from './useDataQuery';

/** The user's worklogs across several weeks (a month grid), by start time. */
export function useWorklogsForWeeks(weeks: string[]): ReadResult<Worklog[]> {
  const result = useDataQueries(
    'worklogs',
    weeks.map((week) => ({ week })),
  );
  const data = result.data?.flat().sort((a, b) => a.startedAt - b.startedAt);
  return { ...result, data };
}

/**
 * The worklogs of a calendar view (a day, week or month around `date`):
 * `all` of the weeks it touches, the `dates` it shows, the `shown` ones on
 * those days and the seconds `logged` in them. A week shows its
 * `workingDays` and any other day with worklogs.
 */
export function useWorklogsInView(
  range: CalendarRange,
  date: string,
  weekStartsOn: number,
  workingDays: readonly number[],
) {
  // Worklogs are kept by ISO Monday week; a week starting on another day
  // spans two of them.
  const result = useWorklogsForWeeks(weeksInRangeOn(range, date, weekStartsOn));
  const all = result.data ?? [];
  const dates = visibleDaysOn(
    range,
    date,
    all.map((w) => w.startedAt),
    weekStartsOn,
    workingDays,
  );
  const shown = all.filter((w) =>
    dates.includes(isoDate(new Date(w.startedAt))),
  );
  const logged = shown.reduce((sum, w) => sum + w.seconds, 0);
  return { ...result, all, dates, shown, logged };
}

/**
 * Timesheet drafts from `from` up to `to` (YYYY-MM-DD, `to` not included),
 * timers' entries among them, as stored: `useLiveWorklogDrafts` grows a
 * running one with the clock.
 */
export function useWorklogDrafts(
  from: string,
  to: string,
): ReadResult<WorklogDraft[]> {
  return useDataQuery('worklogDrafts', { from, to });
}

/** Whether the drafts from `from` up to `to` still hold (`stale`: why not). */
export function useWorklogDraftsStatus(
  from: string,
  to: string,
): ReadResult<{ stale: string | null }> {
  return useDataQuery('worklogDraftsStatus', { from, to });
}

/** One of the user's worklogs by id, read once (a command's handler). */
export const readWorklog = (id: string) => readOnce('worklog', { id });

/** One draft or timer's entry by id, read once (a command's handler). */
export const readWorklogDraft = (id: string) =>
  readOnce('worklogDraft', { id });
