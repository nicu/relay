// How Jira statuses map onto the app's status icons and issue groups (list
// groups, board columns). DEFAULT_COLUMNS stands in until the settings page
// lets users define their own columns and flows with the same shape.

import type {
  Issue,
  IssueRef,
  IssueStatus,
  StatusCategory,
} from './data/models';
import type { ProjectStatuses } from './data/rules';
import type { IssueGrouping } from './issue-display';
import type { ProjectRef } from './projects';
import { compareReleaseNames } from './release-names';
import {
  isLate,
  issueRelease,
  releaseDueText,
  type ReleaseSchedule,
} from './release-schedule';
import {
  laneDetail,
  laneOf,
  upcomingRole,
  type ReleaseLane,
  type ReleasePlace,
} from './release-lanes';

/** A status as something names it: an id when known, and its name. */
interface StatusNamed {
  id?: string;
  name: string;
}

const statusName = (status: StatusNamed) => status.name.trim().toLowerCase();

/**
 * Same status: by id when both have one, else by name (any case). A rule's
 * status with an empty id matches by name (docs/rules.md › Model).
 */
export const sameStatus = (a: StatusNamed, b: StatusNamed) =>
  a.id && b.id ? a.id === b.id : statusName(a) === statusName(b);

/**
 * Same id or same name (any case): a batch move's target names a status
 * that each project may have under its own id (planBatchMove).
 */
export const sameStatusIdOrName = (a: StatusNamed, b: StatusNamed) =>
  (!!a.id && a.id === b.id) || statusName(a) === statusName(b);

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
   * Statuses named like this land here first, whatever their kind, unless
   * done (the epic page's Blocked, out of To do and In progress).
   */
  names?: RegExp;
  /** Statuses by their exact name (any case): one Jira status's column. */
  statuses?: readonly string[];
  /** Its status's icon, when its kinds don't say (a Jira status's column). */
  icon?: StatusKind;
  /** Its place in the workflow when its kinds don't say (Jira status columns). */
  rank?: number;
}

export const DEFAULT_COLUMNS: IssueColumn[] = [
  { id: 'todo', title: 'To do', tone: 'muted', kinds: ['todo'] },
  {
    id: 'in-progress',
    title: 'In progress',
    // The accent, as its status icon (tokens.css: --status-progress).
    tone: 'sel',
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
 * An epic's children by status (the epic page's groups and board columns,
 * its progress bar): blocked ones split out of To do and In progress.
 */
export const EPIC_COLUMNS: IssueColumn[] = [
  {
    id: 'blocked',
    title: 'Blocked',
    tone: 'bad',
    kinds: [],
    names: /\b(block|imped|on hold)/i,
  },
  ...DEFAULT_COLUMNS,
];

/**
 * Jira's workflow order: its status categories (to do, in progress, done),
 * then the app's kinds within In progress. Groups, columns and the Status
 * ordering all follow it.
 */
export const CATEGORY_ORDER: readonly StatusCategory[] = [
  'new',
  'indeterminate',
  'done',
];
const KIND_ORDER: readonly StatusKind[] = [
  'todo',
  'inProgress',
  'changesRequested',
  'inReview',
  'inQA',
  'failedQA',
  'ready',
];

/**
 * A column's place in the workflow: its earliest kind's. A column matched
 * only by name (Blocked) is work started and stopped: after In progress.
 */
function columnRank(column: IssueColumn): number {
  if (column.rank !== undefined) return column.rank;
  if (column.kinds.length === 0) return KIND_ORDER.indexOf('inProgress') + 0.5;
  return Math.min(...column.kinds.map((kind) => KIND_ORDER.indexOf(kind)));
}

/** Columns in workflow order, To do first and Done last. */
export function workflowColumns(
  columns: readonly IssueColumn[],
): IssueColumn[] {
  return [...columns].sort((a, b) => columnRank(a) - columnRank(b));
}

/**
 * Where each project's statuses sit in its workflow, as stored locally
 * (`projectStatuses`, in Jira's order): `PROJECT/statusId` → position.
 */
export type StatusOrder = ReadonlyMap<string, number>;

export function statusOrder(projects: readonly ProjectStatuses[]): StatusOrder {
  const order = new Map<string, number>();
  for (const project of projects) {
    project.statuses.forEach((status, index) =>
      order.set(`${project.projectKey}/${status.id}`, index),
    );
  }
  return order;
}

/**
 * Two issues' statuses in workflow order: category (to do, in progress,
 * done), then the project's own order when stored, then the app's kinds,
 * then name.
 */
export function compareStatus(
  a: Pick<Issue, 'projectKey' | 'status'>,
  b: Pick<Issue, 'projectKey' | 'status'>,
  order?: StatusOrder,
): number {
  const category =
    CATEGORY_ORDER.indexOf(a.status.category) -
    CATEGORY_ORDER.indexOf(b.status.category);
  if (category !== 0) return category;
  const positionA = order?.get(`${a.projectKey}/${a.status.id}`);
  const positionB = order?.get(`${b.projectKey}/${b.status.id}`);
  if (
    positionA !== undefined &&
    positionB !== undefined &&
    a.projectKey === b.projectKey
  ) {
    if (positionA !== positionB) return positionA - positionB;
  }
  const kind =
    KIND_ORDER.indexOf(statusKind(a.status)) -
    KIND_ORDER.indexOf(statusKind(b.status));
  return kind || a.status.name.localeCompare(b.status.name);
}

/** The column an issue's status lands in, if any. */
/**
 * What moving an issue into a column comes to: nothing (`here`), no way
 * there in its workflow (`none`), or the status or statuses that lead there.
 */
export type ColumnMove =
  | { state: 'here' | 'none' }
  | { state: 'one'; to: IssueStatus }
  | { state: 'several'; to: IssueStatus[] };

/** Where a board puts a status (one no column takes: the first column). */
export function columnHolding(
  status: IssueStatus,
  columns: readonly IssueColumn[],
): IssueColumn {
  return columnOf(status, columns) ?? columns[0];
}

/** Moving from `current` into `target`, given the workflow's `moves`. */
export function planColumnMove(
  current: IssueStatus,
  moves: readonly IssueStatus[],
  target: IssueColumn,
  columns: readonly IssueColumn[],
): ColumnMove {
  if (columnHolding(current, columns) === target) return { state: 'here' };
  const fits = moves.filter(
    (to) => to.id !== current.id && columnHolding(to, columns) === target,
  );
  if (fits.length === 0) return { state: 'none' };
  return fits.length === 1
    ? { state: 'one', to: fits[0] }
    : { state: 'several', to: fits };
}

export function columnOf(
  status: IssueStatus,
  columns: readonly IssueColumn[] = DEFAULT_COLUMNS,
): IssueColumn | undefined {
  const name = status.name.trim().toLowerCase();
  const exact = columns.find((column) => column.statuses?.includes(name));
  if (exact) return exact;
  const named = columns.find(
    (column) => status.category !== 'done' && column.names?.test(status.name),
  );
  if (named) return named;
  const kind = statusKind(status);
  return columns.find((column) => column.kinds.includes(kind));
}

/**
 * Where a status name sits within its category, for statuses Jira gives no
 * order for (without a board, Jira's own order is arbitrary): its stage
 * (backlog, requirements, design, building, blocked, review, ready to
 * test, testing, tested), after its environment (none, DEV, UAT, PROD), so
 * each environment's testing follows the last.
 */
export function stageRank(name: string): number {
  const text = name.toLowerCase();
  const envs: [RegExp, number][] = [
    [/\bprod/, 3],
    [/\buat\b|\bstag/, 2],
    [/\bdev\b|\bqa\b/, 1],
  ];
  const env = envs.find(([pattern]) => pattern.test(text))?.[1] ?? 0;
  const stages: [RegExp, number][] = [
    [/backlog/, 0],
    [/\bopen\b|to ?do|\bnew\b/, 1],
    [/requirement|analys|refine/, 2],
    [/approved|ready for dev|selected/, 3],
    [/design/, 4],
    [/construct|develop|progress|implement|build/, 5],
    [/block|imped|hold/, 6],
    [/review/, 7],
    [/ready (to|for) (test|qa)|to test/, 8],
    [/complete|passed|tested|verified|done/, 10],
    [/test|qa|verif/, 9],
  ];
  const stage = stages.find(([pattern]) => pattern.test(text))?.[1] ?? 5.5;
  return env * 20 + stage;
}

/**
 * One column per Jira status the issues are in, and `statuses` besides
 * (their projects' others, for a board's empty columns), by name, so a
 * status several projects share is one column; in workflow order: To do,
 * In progress, Done, each by stage (`stageRank`). Each takes its status's
 * tone, as the status columns do.
 */
export function jiraStatusColumns(
  issues: readonly Pick<Issue, 'status'>[],
  statuses: readonly IssueStatus[] = [],
): IssueColumn[] {
  const byName = new Map<string, IssueStatus>();
  for (const status of [...issues.map((issue) => issue.status), ...statuses]) {
    const name = status.name.trim().toLowerCase();
    if (!byName.has(name)) byName.set(name, status);
  }
  return [...byName].map(([name, status]) => ({
    id: `jira:${name}`,
    title: status.name,
    tone: (columnOf(status, EPIC_COLUMNS) ?? DEFAULT_COLUMNS[0]).tone,
    kinds: [],
    icon: statusKind(status),
    statuses: [name],
    rank: CATEGORY_ORDER.indexOf(status.category) * 100 + stageRank(name),
  }));
}

/**
 * The status menu's groups (`EPIC_COLUMNS`: To do, In progress, Blocked, In
 * review, Done) that the issues' statuses, or `statuses` besides, land in;
 * a status no group takes lands in the first, as `groupIssues` puts it.
 */
export function statusGroupColumns(
  issues: readonly Pick<Issue, 'status'>[],
  statuses: readonly IssueStatus[] = [],
): IssueColumn[] {
  const ordered = workflowColumns(EPIC_COLUMNS);
  const used = new Set(
    [...issues.map((issue) => issue.status), ...statuses].map(
      (status) => columnOf(status, ordered) ?? ordered[0],
    ),
  );
  return ordered.filter((column) => used.has(column));
}

/**
 * The columns issues are grouped into by status: one per Jira status they
 * are in (`status`) or per status group (`statusGroup`), and those of
 * `statuses` besides; none for other groupings.
 */
export function statusColumns(
  grouping: IssueGrouping,
  issues: readonly Pick<Issue, 'status'>[],
  statuses: readonly IssueStatus[] = [],
): readonly IssueColumn[] | undefined {
  if (grouping === 'status') return jiraStatusColumns(issues, statuses);
  if (grouping === 'statusGroup') return statusGroupColumns(issues, statuses);
  return undefined;
}

/**
 * A board column's key in View › Columns (`IssueDisplay.hiddenStatuses`): a
 * Jira status's column by its lower-case name, a status group's
 * `group:<id>`.
 */
export const columnKey = (column: IssueColumn) =>
  column.statuses?.[0] ?? `group:${column.id}`;

/**
 * What View › Columns lists for a board grouped by `grouping`: the columns
 * the projects' statuses make (each status, or each status group), in
 * workflow order; none for a grouping that isn't by status.
 */
export function boardColumnChoices(
  grouping: IssueGrouping,
  statuses: readonly IssueStatus[],
): IssueColumn[] {
  return workflowColumns(statusColumns(grouping, [], statuses) ?? []);
}

/**
 * A board's groups less the columns unchecked under View › Columns, issues
 * and all: a column shows only while it's checked.
 */
export function shownBoardGroups<G extends { id: string }>(
  groups: readonly G[],
  columns: readonly IssueColumn[] | undefined,
  hidden: readonly string[],
): G[] {
  if (!columns || hidden.length === 0) return [...groups];
  const gone = new Set(
    columns
      .filter((column) => hidden.includes(columnKey(column)))
      .map((column) => `status:${column.id}`),
  );
  return groups.filter((group) => !gone.has(group.id));
}

/** The statuses of the issues' projects, as stored (for empty columns). */
export function projectsStatuses(
  issues: readonly Pick<Issue, 'projectKey'>[],
  projects: readonly ProjectStatuses[],
): IssueStatus[] {
  const keys = new Set(issues.map((issue) => issue.projectKey));
  return projects
    .filter((project) => keys.has(project.projectKey))
    .flatMap((project) => project.statuses);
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

/** An epic as chips draw it: its summary (else key) and identity swatch. */
export function epicView(epic: IssueRef) {
  return { name: epic.summary || epic.key, tone: epicTone(epic.key) };
}

/**
 * What marks a group: a status-colour dot, an epic's identity swatch, or a
 * release's place in time (the Releases page: shipped, current, next; a
 * current one past its date is late).
 */
export type GroupMarker =
  | { kind: 'dot'; tone: GroupTone }
  /** A status's group: its status icon (a status always shows as its icon). */
  | { kind: 'status'; status: StatusKind }
  | { kind: 'swatch'; tone: EpicTone }
  /** A priority's group: its dot (a custom priority's is plain). */
  | { kind: 'priority'; level?: PriorityLevel }
  /** A person's group: their avatar (Unassigned's empty). */
  | { kind: 'person'; name: string; avatarUrl?: string; empty?: boolean }
  | ({ kind: 'release' } & ReleasePlace);

export interface IssueGroup<T extends Issue = Issue> {
  /** Unique across groupings (`status:todo`, `epic:ONE-12`), for collapse state. */
  id: string;
  title: string;
  marker: GroupMarker;
  issues: T[];
  /** A quiet line at its header's end (a release's day and how soon). */
  detail?: string;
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

/**
 * One group per priority, Jira's levels highest first, then custom ones by
 * name, No priority last; each with its dot.
 */
function groupByPriority<T extends Issue>(
  issues: readonly T[],
): IssueGroup<T>[] {
  const groups = groupByRef(
    issues,
    'priority',
    (issue) =>
      issue.priority
        ? {
            key: issue.priority.toLowerCase(),
            summary: issue.priority,
            marker: { kind: 'priority', level: priorityLevel(issue.priority) },
          }
        : undefined,
    'No priority',
  );
  const rank = (group: IssueGroup<T>) => {
    if (group.id === 'priority:none') return PRIORITY_LEVELS.length + 1;
    const level = priorityLevel(group.title);
    return level ? PRIORITY_LEVELS.indexOf(level) : PRIORITY_LEVELS.length;
  };
  return groups.sort(
    (a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title),
  );
}

/**
 * One group per release, each issue in its soonest (`issueRelease`): late
 * ones first, then by date, undated, those left behind, those already
 * released by name, and No release last. A header says when (`Tue 24 Nov · 3 working days left`).
 */
function groupByRelease<T extends Issue>(
  issues: readonly T[],
  schedule: ReleaseSchedule | undefined,
): IssueGroup<T>[] {
  if (schedule?.lanes) return groupByLane(issues, schedule, schedule.lanes);
  const releases = schedule?.releases ?? [];
  const groups = new Map<string, IssueGroup<T> & { at: number }>();
  const rest: T[] = [];
  for (const issue of issues) {
    const release = issueRelease(issue.fixVersions, releases);
    if (!release) {
      rest.push(issue);
      continue;
    }
    let group = groups.get(release.key);
    if (!group) {
      const { upcoming } = release;
      const place =
        upcoming && schedule
          ? upcomingRole(upcoming, releases, schedule.now, schedule.known)
          : ({ role: 'recent', late: false } as const);
      group = {
        id: `release:${release.key}`,
        title: release.name,
        // Shipped, current or next, as on the Releases page; one left
        // behind has none of those marks, nor is it late.
        marker:
          place.role && !upcoming?.leftBehind
            ? { kind: 'release', ...place }
            : NONE,
        detail:
          upcoming && schedule
            ? releaseDueText(upcoming, schedule.now, schedule.calendar)
            : 'released',
        issues: [],
        // Those left behind after every upcoming one.
        at: upcoming
          ? releases.indexOf(upcoming) +
            (upcoming.leftBehind ? releases.length : 0)
          : Infinity,
      };
      groups.set(release.key, group);
    }
    group.issues.push(issue);
  }
  const sorted = [...groups.values()]
    .sort((a, b) => a.at - b.at || compareReleaseNames(a.title, b.title))
    .map(({ at: _at, ...group }) => group);
  if (rest.length > 0) {
    sorted.push({
      id: 'release:none',
      title: 'No release',
      marker: NONE,
      issues: rest,
    });
  }
  return sorted;
}

/**
 * The Releases page's groups: one per lane (shipped, current, next), in its
 * order, empty ones too (a board column to drag into); each issue in the
 * first lane its fix versions name; the rest under No release.
 */
function groupByLane<T extends Issue>(
  issues: readonly T[],
  schedule: ReleaseSchedule,
  lanes: readonly ReleaseLane[],
): IssueGroup<T>[] {
  const groups = lanes.map((lane): IssueGroup<T> => ({
    id: `release:${lane.key}`,
    title: lane.name,
    marker: {
      kind: 'release',
      role: lane.role,
      late: !lane.released && !!lane.date && isLate(lane, schedule.now),
    },
    detail: laneDetail(lane, schedule.now, schedule.calendar),
    issues: [],
  }));
  const rest: T[] = [];
  for (const issue of issues) {
    const lane = laneOf(issue.fixVersions, lanes);
    if (lane) groups[lanes.indexOf(lane)].issues.push(issue);
    else rest.push(issue);
  }
  // How far along each is: `· 6/14 done`.
  for (const group of groups) {
    const done = group.issues.filter(
      (issue) => issue.status.category === 'done',
    ).length;
    if (group.issues.length > 0)
      group.detail = `${group.detail} · ${done}/${group.issues.length} done`;
  }
  if (rest.length > 0)
    groups.push({
      id: 'release:none',
      title: 'No release',
      marker: NONE,
      issues: rest,
    });
  return groups;
}

/**
 * A status column's group mark: its status's icon, or a dot in its tone for
 * a column no one status stands for (Blocked).
 */
export function columnMarker(column: IssueColumn): GroupMarker {
  const status = column.icon ?? column.kinds[0];
  return status
    ? { kind: 'status', status }
    : { kind: 'dot', tone: column.tone };
}

/**
 * Splits issues into groups per the view's grouping, keeping their order.
 * `projects`: the browsable projects, whose names title the Project groups
 * (else their keys); `schedule`: the upcoming releases the Release groups
 * order and date by.
 */
export function groupIssues<T extends Issue>(
  issues: readonly T[],
  grouping: IssueGrouping,
  columns: readonly IssueColumn[] = jiraStatusColumns(issues),
  projects: readonly ProjectRef[] = [],
  schedule?: ReleaseSchedule,
): IssueGroup<T>[] {
  switch (grouping) {
    case 'release':
      return groupByRelease(issues, schedule);
    case 'status':
    case 'statusGroup': {
      // Workflow order whatever order the columns were listed in.
      const ordered = workflowColumns(columns);
      const groups: IssueGroup<T>[] = ordered.map((column) => ({
        id: `status:${column.id}`,
        title: column.title,
        marker: columnMarker(column),
        issues: [],
      }));
      for (const issue of issues) {
        const column = columnOf(issue.status, ordered);
        groups[column ? ordered.indexOf(column) : 0]?.issues.push(issue);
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
    case 'project': {
      const names = new Map(
        projects.map((project) => [project.key, project.name]),
      );
      return groupByRef(
        issues,
        'project',
        (issue) => ({
          key: issue.projectKey,
          summary: names.get(issue.projectKey) ?? issue.projectKey,
          marker: NONE,
        }),
        'No project',
      );
    }
    case 'assignee': {
      const groups = groupByRef(
        issues,
        'assignee',
        (issue) =>
          issue.assignee && {
            key: issue.assignee.id,
            summary: issue.assignee.name,
            marker: {
              kind: 'person',
              name: issue.assignee.name,
              avatarUrl: issue.assignee.avatarUrl,
            },
          },
        'Unassigned',
      );
      const none = groups.at(-1);
      if (none?.id === 'assignee:none') {
        none.marker = { kind: 'person', name: 'Unassigned', empty: true };
      }
      return groups;
    }
    case 'priority':
      return groupByPriority(issues);
    case 'none':
    // A view's own groups (Standup's, My work's Next, a release's
    // Readiness) are the view's to make; without it, one.
    case 'standup':
    case 'next':
    case 'readiness':
      return [
        { id: 'all', title: 'All issues', marker: NONE, issues: [...issues] },
      ];
  }
}
