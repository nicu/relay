import {
  isoDate,
  visibleDaysOn,
  weeksInRangeOn,
  type CalendarRange,
} from '../../shared/calendar';
import { useMemo } from 'react';
import type { Worklog, WorklogDraft } from '../../shared/data/models';
import { entrySeconds } from '../../shared/timers';
import { useNow } from '../hooks/useNow';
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
 * timers' entries among them: a running one grows with the clock.
 */
export function useWorklogDrafts(
  from: string,
  to: string,
): ReadResult<WorklogDraft[]> {
  const read = useDataQuery('worklogDrafts', { from, to });
  const live =
    read.data?.some((draft) => draft.timer && draft.timer.runningSince) ??
    false;
  const now = useNow(live ? 15_000 : 3_600_000);
  const data = useMemo(
    () =>
      live
        ? read.data?.map((draft) =>
            draft.timer?.runningSince
              ? {
                  ...draft,
                  seconds: entrySeconds(
                    {
                      seconds: draft.timer.held,
                      runningSince: draft.timer.runningSince,
                    },
                    now,
                  ),
                }
              : draft,
          )
        : read.data,
    [read.data, live, now],
  );
  return data === read.data ? read : { ...read, data };
}

/** Whether the drafts from `from` up to `to` still hold (`stale`: why not). */
export function useWorklogDraftsStatus(
  from: string,
  to: string,
): ReadResult<{ stale: string | null }> {
  return useDataQuery('worklogDraftsStatus', { from, to });
}
