// How an issue view is displayed: grouping, sub-issues, visible properties.
// Held in main (store `issues.display`), changed only by `issues.*Display`
// commands. Each view (`needs-me`, `epic:ONE-12`) may override the default.

export type IssueGrouping = 'status' | 'epic' | 'parent' | 'none';

/** Optional parts of a row or card. Key, status and title always show. */
export type IssueProperty = 'epic' | 'parent' | 'updated';

export interface IssueDisplay {
  grouping: IssueGrouping;
  /** Subtasks appear alongside their parents' siblings. */
  showSubIssues: boolean;
  properties: IssueProperty[];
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

export const ISSUE_PROPERTIES: { value: IssueProperty; label: string }[] = [
  { value: 'epic', label: 'Epic' },
  { value: 'parent', label: 'Parent' },
  { value: 'updated', label: 'Updated' },
];

export const BUILT_IN_DISPLAY: IssueDisplay = {
  grouping: 'status',
  showSubIssues: true,
  properties: ['epic', 'parent', 'updated'],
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
  return {
    grouping,
    showSubIssues:
      typeof input.showSubIssues === 'boolean'
        ? input.showSubIssues
        : BUILT_IN_DISPLAY.showSubIssues,
    properties,
  };
}
