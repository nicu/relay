import { isoDate, startOfWeekOn, addDays } from '../../shared/calendar';
import { useDataQuery } from './useDataQuery';

/**
 * What the sidebar's counts are made from (`sidebarPages`), besides the
 * assigned issues it already reads: read quietly, only what's stored, never
 * a Jira request for them (the sidebar is always shown; each page refreshes
 * its own data when it's opened). Each is a worker's read or a local one,
 * and follows its tables, so a count changes as soon as what it counts does.
 */
export function useSidebarCounts(now: number, weekStartsOn: number) {
  const today = isoDate(new Date(now));
  const week = startOfWeekOn(today, weekStartsOn);
  const quiet = { sync: false };
  return {
    triage: useDataQuery('issueList', { view: 'triage' }, undefined, quiet)
      .data,
    drafts: useDataQuery(
      'worklogDrafts',
      { from: week, to: addDays(week, 7) },
      undefined,
      quiet,
    ).data,
    releases: useDataQuery('releaseLanes', {}, undefined, quiet).data,
  };
}
