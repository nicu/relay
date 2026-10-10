import type { Worklog } from '../../shared/data/models';
import { useDataQueries, useDataQuery, type ReadResult } from './useDataQuery';

/** The user's worklogs in the week starting `week` (Monday, YYYY-MM-DD). */
export function useWorklogs(week: string): ReadResult<Worklog[]> {
  return useDataQuery('worklogs', { week });
}

/** The user's worklogs across several weeks (a month grid), by start time. */
export function useWorklogsForWeeks(weeks: string[]): ReadResult<Worklog[]> {
  const result = useDataQueries(
    'worklogs',
    weeks.map((week) => ({ week })),
  );
  const data = result.data?.flat().sort((a, b) => a.startedAt - b.startedAt);
  return { ...result, data };
}
