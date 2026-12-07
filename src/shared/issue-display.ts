// How an issue view is shown (its View menu): grouping, ordering, a
// board's status columns. Held in main (store `issues.display`), changed only by `issues.*Display`
// commands. Each view (`needs-me`, `epic:ONE-12`) may override the default.

import type { CalendarRange } from './calendar';
import { CALENDAR_BY, type CalendarBy } from './issue-calendar';
import type { Issue } from './data/models';
import { viewKind } from './view-state';
import { compareStatus, type StatusOrder } from './workflow';

/**
 * `status`: one group per Jira status, in workflow order; `statusGroup`:
 * one per group of the status menu (To do, In progress, Blocked, In
 * review, Done), each with every status in it; `project`: one per Jira
 * project, by its name; `release`: one per release, soonest first
 * (`issueRelease`).
 */
export type IssueGrouping =
  | 'status'
  | 'statusGroup'
  | 'epic'
  | 'project'
  | 'release'
  /** Who has it, the busiest first, Unassigned last. */
  | 'assignee'
  /** Highest to lowest, No priority last. */
  | 'priority'
  | 'none'
  /** A standup's sections: My work's Standup view only (`OWN_GROUPINGS`). */
  | 'standup'
  /** What to do next: My work only (`OWN_GROUPINGS`, `nextSections`). */
  | 'next'
  /** How ready for its release: a release's page only (`readinessSection`). */
  | 'readiness';

/** What issues are sorted by, inside their groups. */
export type IssueOrdering = 'updated' | 'created' | 'status' | 'key';

/** `asc`: oldest, earliest in the workflow, lowest key first. */
export type SortDirection = 'asc' | 'desc';

export interface IssueDisplay {
  grouping: IssueGrouping;
  ordering: IssueOrdering;
  direction: SortDirection;
  /**
   * A board grouped by status shows every status of its projects (off:
   * those with issues only), so a card can be dragged to any of them.
   */
  emptyColumns: boolean;
  /**
   * The board columns unchecked under View › Columns (`columnKey`: a
   * status's lower-case name, a status group's `group:<id>`): the board
   * leaves them out, issues and all.
   */
  hiddenStatuses: string[];
  /**
   * What the Calendar layout shows: a month or a week grid, or one day's
   * issues as a list (a day's "+N").
   */
  calendarRange: CalendarRange;
  /** The calendar feed's events (days out of office) on the Calendar's days. */
  calendarEvents: boolean;
  /** Which of an issue's dates places it on the Calendar. */
  calendarBy: CalendarBy;
  /**
   * The Timeline burn-up's third line: issues that reached this status or
   * one past it in the workflow (a status's lower-case name, as
   * `hiddenStatuses`), else null for none. Drawn from Jira's changelogs,
   * read only while it's set.
   */
  burnupStatus: string | null;
}

export interface IssueDisplayState {
  /**
   * The options each view last had, by its key (`viewKind`: every epic,
   * project or release shares its kind's); a view without any shows
   * `BUILT_IN_DISPLAY`.
   */
  views: Record<string, IssueDisplay>;
}

export const ISSUE_GROUPINGS: { value: IssueGrouping; label: string }[] = [
  { value: 'status', label: 'Status' },
  { value: 'statusGroup', label: 'Status group' },
  { value: 'epic', label: 'Epic' },
  { value: 'project', label: 'Project' },
  { value: 'release', label: 'Release' },
  { value: 'assignee', label: 'Assignee' },
  { value: 'priority', label: 'Priority' },
  { value: 'none', label: 'None' },
  { value: 'standup', label: 'Standup' },
  { value: 'next', label: 'Next' },
  { value: 'readiness', label: 'Readiness' },
];

/**
 * Groupings only a view that brings its own groups offers (Standup's
 * Yesterday, Today, Blockers; My work's Next; a release's Readiness); every
 * other view offers the rest.
 */
export const OWN_GROUPINGS: readonly IssueGrouping[] = [
  'standup',
  'next',
  'readiness',
];

/**
 * Groupings only a view whose issues are anyone's offers (a project's, an
 * epic's, a release's page: `withPeople`); My work's are all yours.
 */
export const PEOPLE_GROUPINGS: readonly IssueGrouping[] = ['assignee'];

/** The groupings a view offers by default. */
export const SHARED_GROUPINGS: readonly IssueGrouping[] = ISSUE_GROUPINGS.map(
  (g) => g.value,
).filter((g) => !OWN_GROUPINGS.includes(g) && !PEOPLE_GROUPINGS.includes(g));

/** An epic's page: no Epic grouping, as every issue there shares it. */
export const EPIC_GROUPINGS: readonly IssueGrouping[] = [
  'status',
  'statusGroup',
  'assignee',
  'priority',
  'none',
];

export const ISSUE_ORDERINGS: { value: IssueOrdering; label: string }[] = [
  { value: 'updated', label: 'Updated' },
  { value: 'created', label: 'Created' },
  { value: 'status', label: 'Status' },
  { value: 'key', label: 'Key' },
];

export const BUILT_IN_DISPLAY: IssueDisplay = {
  grouping: 'status',
  ordering: 'updated',
  direction: 'desc',
  emptyColumns: true,
  hiddenStatuses: [],
  calendarRange: 'month',
  calendarEvents: true,
  calendarBy: 'due',
  burnupStatus: null,
};

/** A view's options: its kind's last ones (`viewKind`), else the built-in. */
export function displayFor(state: IssueDisplayState, view: string) {
  return state.views[viewKind(view)] ?? BUILT_IN_DISPLAY;
}

/** Whether a view has options of its own, or its kind's (`viewKind`). */
export const hasDisplay = (state: IssueDisplayState, view: string) =>
  viewKind(view) in state.views;

/**
 * Stored options as kinds share them (`viewKind`): each view's, normalised,
 * a kind taking its pages' last when it has none (kept per page, with a
 * default, before Dec 2026).
 */
export function normalizeDisplayState(value: unknown): IssueDisplayState {
  const stored = (value ?? {}) as { views?: Record<string, unknown> };
  const views: Record<string, IssueDisplay> = {};
  for (const [view, display] of Object.entries(stored.views ?? {})) {
    const kind = viewKind(view);
    if (kind !== view && stored.views?.[kind] !== undefined) continue;
    views[kind] = normalizeDisplay(display);
  }
  return { views };
}

/** Coerces untrusted input (IPC params, stored JSON) into valid options. */
export function normalizeDisplay(value: unknown): IssueDisplay {
  const input = (value ?? {}) as Partial<IssueDisplay>;
  const grouping = ISSUE_GROUPINGS.some((g) => g.value === input.grouping)
    ? (input.grouping as IssueGrouping)
    : BUILT_IN_DISPLAY.grouping;
  const ordering = ISSUE_ORDERINGS.some((o) => o.value === input.ordering)
    ? (input.ordering as IssueOrdering)
    : BUILT_IN_DISPLAY.ordering;
  const direction =
    input.direction === 'asc' || input.direction === 'desc'
      ? input.direction
      : BUILT_IN_DISPLAY.direction;
  return {
    grouping,
    ordering,
    direction,
    emptyColumns:
      typeof input.emptyColumns === 'boolean'
        ? input.emptyColumns
        : BUILT_IN_DISPLAY.emptyColumns,
    hiddenStatuses: Array.isArray(input.hiddenStatuses)
      ? [
          ...new Set(
            input.hiddenStatuses
              .filter((name): name is string => typeof name === 'string')
              .map((name) => name.trim().toLowerCase()),
          ),
        ]
      : BUILT_IN_DISPLAY.hiddenStatuses,
    calendarRange:
      input.calendarRange === 'day' ||
      input.calendarRange === 'week' ||
      input.calendarRange === 'month'
        ? input.calendarRange
        : BUILT_IN_DISPLAY.calendarRange,
    calendarEvents:
      typeof input.calendarEvents === 'boolean'
        ? input.calendarEvents
        : BUILT_IN_DISPLAY.calendarEvents,
    calendarBy: CALENDAR_BY.some((one) => one.value === input.calendarBy)
      ? (input.calendarBy as CalendarBy)
      : BUILT_IN_DISPLAY.calendarBy,
    burnupStatus:
      typeof input.burnupStatus === 'string' && input.burnupStatus.trim()
        ? input.burnupStatus.trim().toLowerCase()
        : BUILT_IN_DISPLAY.burnupStatus,
  };
}

/**
 * The issues in the view's ordering and direction (a stable sort, so ties
 * keep Jira's order). `statuses`: the projects' workflow order, for Status.
 */
export function sortIssues<T extends Issue>(
  issues: readonly T[],
  { ordering, direction }: Pick<IssueDisplay, 'ordering' | 'direction'>,
  statuses?: StatusOrder,
): T[] {
  const compare = (a: T, b: T): number => {
    switch (ordering) {
      case 'updated':
        return a.updatedAt - b.updatedAt;
      case 'created':
        return a.createdAt - b.createdAt;
      case 'status':
        return compareStatus(a, b, statuses);
      case 'key':
        return a.key.localeCompare(b.key, undefined, { numeric: true });
    }
  };
  const sign = direction === 'asc' ? 1 : -1;
  return [...issues].sort((a, b) => sign * compare(a, b));
}
