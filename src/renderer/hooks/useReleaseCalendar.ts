import { useMemo } from 'react';
import type { CalendarRange } from '../../shared/calendar';
import type { FilterSubject } from '../../shared/issue-filters';
import type { ProjectRef } from '../../shared/projects';
import {
  filterReleaseIssues,
  filterReleases,
  RELEASE_FILTER_FIELDS,
  releaseFilterChoices,
  releasesInPeriod,
  RELEASES_CALENDAR_VIEW,
} from '../../shared/release-filters';
import {
  releaseMarks,
  releasesByDay,
  type ReleaseLane,
} from '../../shared/release-lanes';
import type { UpcomingRelease } from '../../shared/release-readiness';
import type { Issue } from '../../shared/data/models';
import { useCalendarPrefs } from './useCalendarPrefs';
import { useIssueFilters } from './useIssueFilters';

/**
 * The Releases page as a calendar, which is of releases: its own filters
 * (Project, Release), the chips and issues they let through, and what its
 * filter bar offers and counts in the period shown. Null without `lanes`
 * (any other view or layout).
 */
export function useReleaseCalendar(
  lanes: readonly ReleaseLane[] | undefined,
  releases: readonly UpcomingRelease[],
  now: number,
) {
  const filters = useIssueFilters(RELEASES_CALENDAR_VIEW);
  const { weekStartsOn } = useCalendarPrefs();
  const chosen = filters.filters;
  const shown = useMemo(() => {
    if (!lanes) return null;
    const marks = releaseMarks(lanes, releases, now);
    const passed = filterReleases(marks, chosen);
    return {
      marks,
      passed,
      days: releasesByDay(passed),
      keep: <T extends Issue>(issues: readonly T[]) =>
        filterReleaseIssues(issues, chosen, passed, lanes),
    };
  }, [lanes, releases, now, chosen]);
  if (!shown) return null;
  return {
    filters,
    days: shown.days,
    keep: shown.keep,
    /** What its filter bar takes, for the period shown. */
    bar: (
      range: CalendarRange,
      date: string,
      projects: readonly ProjectRef[],
    ): { subject: FilterSubject; total: number; shown: number } => {
      const inPeriod = releasesInPeriod(shown.marks, range, date, weekStartsOn);
      return {
        subject: {
          noun: 'release',
          fields: RELEASE_FILTER_FIELDS,
          choicesOf: (field) =>
            releaseFilterChoices(shown.marks, inPeriod, field, projects),
        },
        total: inPeriod.length,
        shown: releasesInPeriod(shown.passed, range, date, weekStartsOn).length,
      };
    },
  };
}
