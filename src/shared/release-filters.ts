// The Releases calendar's filter (docs/plans/releases-page.md): it filters
// releases, and their issues follow. Kept as any view's filters
// (`issues.filters`, the same commands), under a view id of its own. Pure.

import { calendarGridDays } from './issue-calendar';
import type { CalendarRange } from './calendar';
import type { Issue } from './data/models';
import type {
  FilterChoice,
  FilterField,
  FilterFieldInfo,
  IssueFilters,
} from './issue-filters';
import type { ProjectRef } from './projects';
import { laneOf, type ReleaseLane, type ReleaseMark } from './release-lanes';

/** The calendar's filters' view id, apart from the page's issue filters. */
export const RELEASES_CALENDAR_VIEW = 'releases:calendar';

export const RELEASE_FILTER_FIELDS: readonly FilterFieldInfo[] = [
  { field: 'project', label: 'Project' },
  { field: 'release', label: 'Release' },
];

/** Release's values: where it stands (`is:`) and its line (`line:BE`). */
const STANDINGS = [
  { id: 'is:current', label: 'Current' },
  { id: 'is:next', label: 'Next' },
  { id: 'is:late', label: 'Late' },
] as const;
const LINE = 'line:';

const standsAs = (mark: ReleaseMark, value: string) =>
  value === 'is:late' ? mark.late : value === `is:${mark.role}`;

/**
 * The releases the filters let through: any of the projects chosen, and
 * any of the standings chosen in any of the lines chosen (Current and BE:
 * BE's current one).
 */
export function filterReleases(
  marks: readonly ReleaseMark[],
  filters: IssueFilters,
): ReleaseMark[] {
  const projects = filters.project ?? [];
  const chosen = filters.release ?? [];
  const lines = chosen.filter((value) => value.startsWith(LINE));
  const standings = chosen.filter((value) => !value.startsWith(LINE));
  return marks.filter(
    (mark) =>
      (!projects.length ||
        mark.projects.some((project) => projects.includes(project))) &&
      (!lines.length || lines.includes(LINE + mark.line)) &&
      (!standings.length || standings.some((value) => standsAs(mark, value))),
  );
}

/** Their issues: of the projects chosen, in a release let through. */
export function filterReleaseIssues<
  T extends Pick<Issue, 'projectKey' | 'fixVersions'>,
>(
  issues: readonly T[],
  filters: IssueFilters,
  passed: readonly ReleaseMark[],
  lanes: readonly ReleaseLane[],
): T[] {
  const projects = filters.project ?? [];
  const keys = filters.release?.length
    ? new Set(passed.map((mark) => mark.key))
    : null;
  return issues.filter((issue) => {
    if (projects.length && !projects.includes(issue.projectKey)) return false;
    if (!keys) return true;
    const lane = laneOf(issue.fixVersions, lanes);
    return !!lane && keys.has(lane.key);
  });
}

/** The releases dated in the period a calendar shows: its day, week or month. */
export function releasesInPeriod(
  marks: readonly ReleaseMark[],
  range: CalendarRange,
  date: string,
  weekStartsOn: number,
): ReleaseMark[] {
  if (range === 'month') {
    // The month itself, not the days its grid borrows from those beside it.
    const month = date.slice(0, 7);
    return marks.filter((mark) => mark.date?.startsWith(month));
  }
  const days = new Set(calendarGridDays(range, date, weekStartsOn));
  return marks.filter((mark) => !!mark.date && days.has(mark.date));
}

/**
 * A field's choices, from every release on the calendar so none goes as it
 * steps, each counted in the period shown (`inPeriod`). Projects by name;
 * Current, Next, Late, then the lines, where there are several.
 */
export function releaseFilterChoices(
  marks: readonly ReleaseMark[],
  inPeriod: readonly ReleaseMark[],
  field: FilterField,
  projects: readonly ProjectRef[] = [],
): FilterChoice[] {
  const counted = (id: string, label: string) => ({
    id,
    label,
    count: filterReleases(inPeriod, { [field]: [id] }).length,
  });
  const dated = marks.filter((mark) => mark.date);
  if (field === 'project') {
    const names = new Map(projects.map(({ key, name }) => [key, name]));
    return [...new Set(dated.flatMap((mark) => mark.projects))]
      .map((key) => counted(key, names.get(key) ?? key))
      .sort((a, b) => a.label.localeCompare(b.label));
  }
  if (field !== 'release') return [];
  const lines = [...new Set(dated.map((mark) => mark.line))].sort();
  return [
    ...STANDINGS.map(({ id, label }) => counted(id, label)),
    ...(lines.length > 1
      ? lines.map((line) => counted(LINE + line, line || 'No line'))
      : []),
  ];
}
