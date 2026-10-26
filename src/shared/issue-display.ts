// How an issue view is shown (its View menu): grouping, ordering, visible
// properties. Held in main (store `issues.display`), changed only by `issues.*Display`
// commands. Each view (`needs-me`, `epic:ONE-12`) may override the default.

import type { Issue } from './data/models';
import { compareStatus, type StatusOrder } from './workflow';

/** `status`: one group per Jira status, in workflow order. */
export type IssueGrouping = 'status' | 'epic' | 'parent' | 'none';

/** What issues are sorted by, inside their groups. */
export type IssueOrdering = 'updated' | 'created' | 'status' | 'key';

/** `asc`: oldest, earliest in the workflow, lowest key first. */
export type SortDirection = 'asc' | 'desc';

/** Optional parts of a row or card. Key, status and title always show. */
export type IssueProperty = 'epic' | 'parent' | 'updated';

export interface IssueDisplay {
  grouping: IssueGrouping;
  ordering: IssueOrdering;
  direction: SortDirection;
  properties: IssueProperty[];
  /**
   * A board grouped by status shows every status of its projects (off:
   * those with issues only), so a card can be dragged to any of them.
   */
  emptyColumns: boolean;
}

export interface IssueDisplayState {
  /** Used by every view without its own options. */
  defaults: IssueDisplay;
  views: Record<string, IssueDisplay>;
}

export const ISSUE_GROUPINGS: { value: IssueGrouping; label: string }[] = [
  { value: 'status', label: 'Status' },
  { value: 'epic', label: 'Epic' },
  { value: 'parent', label: 'Parent' },
  { value: 'none', label: 'None' },
];

export const ISSUE_ORDERINGS: { value: IssueOrdering; label: string }[] = [
  { value: 'updated', label: 'Updated' },
  { value: 'created', label: 'Created' },
  { value: 'status', label: 'Status' },
  { value: 'key', label: 'Key' },
];

export const ISSUE_PROPERTIES: { value: IssueProperty; label: string }[] = [
  { value: 'epic', label: 'Epic' },
  { value: 'parent', label: 'Parent' },
  { value: 'updated', label: 'Updated' },
];

export const BUILT_IN_DISPLAY: IssueDisplay = {
  grouping: 'status',
  ordering: 'updated',
  direction: 'desc',
  properties: ['epic', 'parent', 'updated'],
  emptyColumns: true,
};

export function displayFor(state: IssueDisplayState, view: string) {
  return state.views[view] ?? state.defaults;
}

/** Coerces untrusted input (IPC params, stored JSON) into valid options. */
export function normalizeDisplay(value: unknown): IssueDisplay {
  const input = (value ?? {}) as Partial<IssueDisplay>;
  const grouping = ISSUE_GROUPINGS.some((g) => g.value === input.grouping)
    ? (input.grouping as IssueGrouping)
    : BUILT_IN_DISPLAY.grouping;
  const properties = Array.isArray(input.properties)
    ? ISSUE_PROPERTIES.map((p) => p.value).filter((p) =>
        input.properties?.includes(p),
      )
    : BUILT_IN_DISPLAY.properties;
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
    properties,
    emptyColumns:
      typeof input.emptyColumns === 'boolean'
        ? input.emptyColumns
        : BUILT_IN_DISPLAY.emptyColumns,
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
