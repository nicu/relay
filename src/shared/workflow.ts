// How Jira statuses map onto the app's status icons and issue groups (list
// groups, board columns). DEFAULT_COLUMNS stands in until the settings page
// lets users define their own columns and flows with the same shape.

import type { Issue, IssueRef, IssueStatus } from './data/models';
import type { IssueGrouping } from './issue-display';

export type StatusKind =
  | 'todo'
  | 'inProgress'
  | 'inReview'
  | 'inQA'
  | 'ready'
  | 'changesRequested'
  | 'failedQA';

/** Best guess from the status category and name until flows are configurable. */
export function statusKind(status: IssueStatus): StatusKind {
  if (status.category === 'done') return 'ready';
  if (status.category === 'new') return 'todo';
  const name = status.name.toLowerCase();
  if (/fail/.test(name)) return 'failedQA';
  if (/changes|rework|reopen/.test(name)) return 'changesRequested';
  if (/\bqa\b|test|verif/.test(name)) return 'inQA';
  if (/review/.test(name)) return 'inReview';
  return 'inProgress';
}

/** A status as chips and labels draw it: its icon kind and Jira name. */
export function statusView(status: IssueStatus) {
  return { kind: statusKind(status), name: status.name };
}

/** Jira's default priorities, each with its own dot. */
export type PriorityLevel = 'highest' | 'high' | 'medium' | 'low' | 'lowest';

const PRIORITY_LEVELS: readonly PriorityLevel[] = [
  'highest',
  'high',
  'medium',
  'low',
  'lowest',
];

/** The level a priority name stands for; undefined for custom priorities. */
export function priorityLevel(name: string): PriorityLevel | undefined {
  const level = name.trim().toLowerCase();
  return PRIORITY_LEVELS.find((known) => known === level);
}

/** Group colours follow the token rule: one meaning per colour. */
export type GroupTone = 'muted' | 'sel' | 'info' | 'rev' | 'ok' | 'bad';

export interface IssueColumn {
  id: string;
  title: string;
  tone: GroupTone;
  /** Issues whose status maps to one of these kinds land in this column. */
  kinds: StatusKind[];
  /**
   * Statuses named like this land here first, whatever their kind (the epic
   * page's Blocked, out of In progress).
   */
  names?: RegExp;
}

export const DEFAULT_COLUMNS: IssueColumn[] = [
  { id: 'todo', title: 'To do', tone: 'muted', kinds: ['todo'] },
  {
    id: 'in-progress',
    title: 'In progress',
    tone: 'info',
    kinds: ['inProgress', 'changesRequested'],
  },
  {
    id: 'in-review',
    title: 'In review',
    tone: 'rev',
    kinds: ['inReview', 'inQA', 'failedQA'],
  },
  { id: 'done', title: 'Done', tone: 'ok', kinds: ['ready'] },
];

/**
 * An epic's children by status (the epic page's groups and its progress
 * bar): blocked ones split out of In progress, attention first.
 */
export const EPIC_COLUMNS: IssueColumn[] = [
  {
    id: 'blocked',
    title: 'Blocked',
    tone: 'bad',
    kinds: [],
    names: /\bblock|imped|on hold/i,
  },
  ...DEFAULT_COLUMNS.filter(
    (column) => column.id !== 'todo' && column.id !== 'done',
  ),
  ...DEFAULT_COLUMNS.filter(
    (column) => column.id === 'todo' || column.id === 'done',
  ),
];

/** The epic page's board: work in flight first, blocked at the end. */
export const EPIC_BOARD_COLUMNS: IssueColumn[] = [
  ...EPIC_COLUMNS.slice(1),
  EPIC_COLUMNS[0],
];

/** The column an issue's status lands in, if any. */
export function columnOf(
  status: IssueStatus,
  columns: readonly IssueColumn[] = DEFAULT_COLUMNS,
): IssueColumn | undefined {
  const named = columns.find(
    (column) =>
      status.category === 'indeterminate' && column.names?.test(status.name),
  );
  if (named) return named;
  const kind = statusKind(status);
  return columns.find((column) => column.kinds.includes(kind));
}

/** Epic colours only mark identity: a stable pick of the six epic swatches. */
/** What an issue type is drawn as; site-specific types fall back to `other`. */
export type IssueTypeKind =
  | 'epic'
  | 'bug'
  | 'story'
  | 'task'
  | 'subtask'
  | 'other';

/** An issue type's name ("Bug", "Sub-task", "User Story") as one of the kinds drawn. */
export function issueTypeKind(type: string | undefined): IssueTypeKind {
  const name = (type ?? '').trim().toLowerCase();
  if (name === 'epic') return 'epic';
  if (name === 'bug' || name === 'defect') return 'bug';
  if (name.includes('story')) return 'story';
  if (name === 'sub-task' || name === 'subtask') return 'subtask';
  if (name === 'task') return 'task';
  return 'other';
}

export type EpicTone = 1 | 2 | 3 | 4 | 5 | 6;

export function epicTone(key: string): EpicTone {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return ((Math.abs(hash) % 6) + 1) as EpicTone;
}

/**
 * The epic `key` as stored issues know it (any one rolling up to it), so a
 * page can show it as an epic before its own row arrives; undefined when no
 * stored issue points at it.
 */
export function knownEpic(
  key: string,
  issues: Iterable<Issue>,
): IssueRef | undefined {
  for (const issue of issues) if (issue.epic?.key === key) return issue.epic;
  return undefined;
}

/** An epic as chips draw it: its summary (else key) and identity swatch. */
export function epicView(epic: IssueRef) {
  return { name: epic.summary || epic.key, tone: epicTone(epic.key) };
}

/** What marks a group: a status-colour dot, or an epic's identity swatch. */
export type GroupMarker =
  | { kind: 'dot'; tone: GroupTone }
  | { kind: 'swatch'; tone: EpicTone };

export interface IssueGroup<T extends Issue = Issue> {
  /** Unique across groupings (`status:todo`, `epic:ONE-12`), for collapse state. */
  id: string;
  title: string;
  marker: GroupMarker;
  issues: T[];
}

const NONE: GroupMarker = { kind: 'dot', tone: 'muted' };

/** Groups keyed by a reference (epic, parent), busiest first, "No …" last. */
function groupByRef<T extends Issue>(
  issues: readonly T[],
  prefix: string,
  refOf: (
    issue: T,
  ) => { key: string; summary: string; marker: GroupMarker } | undefined,
  noneTitle: string,
): IssueGroup<T>[] {
  const groups = new Map<string, IssueGroup<T>>();
  const rest: T[] = [];
  for (const issue of issues) {
    const ref = refOf(issue);
    if (!ref) {
      rest.push(issue);
      continue;
    }
    let group = groups.get(ref.key);
    if (!group) {
      group = {
        id: `${prefix}:${ref.key}`,
        title: ref.summary || ref.key,
        marker: ref.marker,
        issues: [],
      };
      groups.set(ref.key, group);
    }
    group.issues.push(issue);
  }
  const sorted = [...groups.values()].sort(
    (a, b) =>
      b.issues.length - a.issues.length || a.title.localeCompare(b.title),
  );
  if (rest.length > 0) {
    sorted.push({
      id: `${prefix}:none`,
      title: noneTitle,
      marker: NONE,
      issues: rest,
    });
  }
  return sorted;
}

/** Splits issues into groups per the view's grouping, keeping their order. */
export function groupIssues<T extends Issue>(
  issues: readonly T[],
  grouping: IssueGrouping,
  columns: readonly IssueColumn[] = DEFAULT_COLUMNS,
): IssueGroup<T>[] {
  switch (grouping) {
    case 'status': {
      const groups: IssueGroup<T>[] = columns.map((column) => ({
        id: `status:${column.id}`,
        title: column.title,
        marker: { kind: 'dot', tone: column.tone },
        issues: [],
      }));
      for (const issue of issues) {
        const column = columnOf(issue.status, columns);
        groups[column ? columns.indexOf(column) : 0]?.issues.push(issue);
      }
      return groups;
    }
    case 'epic':
      return groupByRef(
        issues,
        'epic',
        (issue) =>
          issue.epic && {
            ...issue.epic,
            marker: { kind: 'swatch', tone: epicTone(issue.epic.key) },
          },
        'No epic',
      );
    case 'parent':
      // The direct parent: a subtask's issue, or a story's epic.
      return groupByRef(
        issues,
        'parent',
        (issue) =>
          issue.parent
            ? { ...issue.parent, marker: NONE }
            : issue.epic && {
                ...issue.epic,
                marker: { kind: 'swatch', tone: epicTone(issue.epic.key) },
              },
        'No parent',
      );
    case 'none':
      return [
        { id: 'all', title: 'All issues', marker: NONE, issues: [...issues] },
      ];
  }
}
