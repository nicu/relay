import { isoDate, startOfWeekOn, addDays } from '../../shared/calendar';
import { useDataQuery } from './useDataQuery';

/**
 * What the sidebar's Timesheet count is made from (`withPageCounts`): this
 * week's drafts, read quietly, only what's stored, never a Jira request
 * (the sidebar is always shown). It follows its tables, so the count
 * changes as soon as the drafts do.
 */
export function useSidebarCounts(now: number, weekStartsOn: number) {
  const today = isoDate(new Date(now));
  const week = startOfWeekOn(today, weekStartsOn);
  const quiet = { sync: false };
  return {
    drafts: useDataQuery(
      'worklogDrafts',
      { from: week, to: addDays(week, 7) },
      undefined,
      quiet,
    ).data,
  };
}
