import type { Face } from './data/models';
// The filters over a list of issues (an epic's page, My work): a chip per
// field, several values within one (any of them), every chip at once. See
// docs/ui-structure.md › Filters.

import { addDays, DAY_MS, isoDate } from './calendar';
import type { Issue } from './data/models';
import type { ProjectRef } from './projects';
import type { UpcomingRelease } from './release-readiness';
import {
  RELEASE_STANDINGS,
  releaseStanding,
  type ReleaseLane,
  type ReleasePlace,
  type ReleaseStanding,
} from './release-lanes';
import { matchesReleaseWhen, RELEASE_WHEN_CHOICES } from './release-schedule';
import type { WorkedOn, WorkedOnWindow } from './worked-on';
import {
  compareStatus,
  epicTone,
  statusKind,
  type EpicTone,
  type StatusKind,
} from './workflow';

/**
 * What a filter bar filters by: the assignee (where people are filtered,
 * its own pill and submenu), then the fields of its Filter menu.
 */
export type FilterField =
  | 'assignee'
  | 'project'
  | 'epic'
  | 'status'
  | 'type'
  | 'release'
  | 'priority'
  | 'reporter'
  | 'links'
  | 'updated'
  | 'created'
  | 'worked'
  | 'due'
  | 'pr';

/** Names spelled out in a pill; the rest are `+N`. */
const MAX_NAMES = 2;

/** `A, B +2` from a list of names. */
export const filterPillNames = (names: string[]) =>
  names.length <= MAX_NAMES
    ? names.join(', ')
    : `${names.slice(0, MAX_NAMES).join(', ')} +${names.length - MAX_NAMES}`;

/** A value meaning "none set" (no priority, no reporter). */
export const NONE = 'none';

/**
 * Values chosen per field; a field with none chosen lets everything
 * through. `project` holds keys, `status`, `type` and `priority` names
 * (lower case), `release` fix version names as Jira spells them (`none`: no
 * version; `when:upcoming`, `when:next`, `when:late`: by the schedule), `assignee` and `reporter` account ids (`none`: nobody), the rest
 * the fixed choices below.
 */
export type IssueFilters = Partial<Record<FilterField, string[]>>;

/** Which way a filter field reads, and how many values it takes. */
export interface FilterFieldInfo {
  field: FilterField;
  label: string;
  /** One value at a time (a date window), not several. */
  single?: boolean;
}

/** The Filter menu's fields, after the assignee. */
export const FILTER_FIELDS: readonly FilterFieldInfo[] = [
  { field: 'project', label: 'Project' },
  { field: 'epic', label: 'Epic' },
  { field: 'status', label: 'Status' },
  { field: 'type', label: 'Type' },
  { field: 'release', label: 'Release' },
  { field: 'priority', label: 'Priority' },
  { field: 'reporter', label: 'Reporter' },
  { field: 'links', label: 'Links' },
  { field: 'updated', label: 'Updated', single: true },
  { field: 'created', label: 'Created', single: true },
  { field: 'worked', label: 'Worked on', single: true },
  { field: 'due', label: 'Due', single: true },
  { field: 'pr', label: 'Pull request', single: true },
];

/** The fixed choices of the fields that have them, in their menus' order. */
export const FIXED_CHOICES: Partial<
  Record<FilterField, { id: string; label: string }[]>
> = {
  links: [
    { id: 'blocked', label: 'Blocked by an open issue' },
    { id: 'blocking', label: 'Blocks an open issue' },
    { id: 'linked', label: 'Has issue links' },
    { id: 'unlinked', label: 'No issue links' },
  ],
  updated: [
    { id: 'day', label: 'In the last day' },
    { id: 'week', label: 'In the last 7 days' },
    { id: 'month', label: 'In the last 30 days' },
    { id: 'stale', label: 'Not in 30 days' },
  ],
  created: [
    { id: 'day', label: 'In the last day' },
    { id: 'week', label: 'In the last 7 days' },
    { id: 'month', label: 'In the last 30 days' },
  ],
  worked: [
    { id: 'week', label: 'This week' },
    { id: 'month', label: 'This month' },
    { id: 'lastMonth', label: 'Last month' },
  ] satisfies { id: WorkedOnWindow; label: string }[],
  due: [
    { id: 'overdue', label: 'Overdue' },
    { id: 'week', label: 'In the next 7 days' },
    { id: 'month', label: 'In the next 30 days' },
    { id: NONE, label: 'No due date' },
  ],
  pr: [
    { id: 'yes', label: 'Has a pull request' },
    { id: 'no', label: 'No pull request' },
  ],
};

/**
 * What some fields read besides the issue: Worked on, the issues the user
 * worked on (query `workedOn`); Release's Upcoming, Next and Late, the
 * upcoming releases (query `releases`). Without them, those match none.
 */
export interface FilterContext {
  workedOn?: WorkedOn;
  releases?: readonly UpcomingRelease[];
  /** Each line's shipped, current and next (`releaseLanes`): Next release's. */
  lanes?: readonly ReleaseLane[];
}

const lower = (text: string) => text.trim().toLowerCase();

function matchesLinks(issue: Issue, value: string) {
  switch (value) {
    case 'blocked':
      return !!issue.blockedBy?.length;
    case 'blocking':
      return !!issue.blocks?.length;
    case 'linked':
      return !!issue.links;
    default:
      return !issue.links;
  }
}

/** How far back an `updated` or `created` value reaches. */
function recentDays(value: string) {
  if (value === 'day') return 1;
  if (value === 'week') return 7;
  return 30;
}

function matchesDue(issue: Issue, value: string, today: string) {
  const due = issue.dueDate;
  if (value === NONE) return !due;
  if (!due) return false;
  if (value === 'overdue') {
    return issue.status.category !== 'done' && due < today;
  }
  return due >= today && due <= addDays(today, value === 'week' ? 7 : 30);
}

/** Whether an issue has one of a field's chosen values. */
function matchesField(
  issue: Issue,
  field: FilterField,
  values: readonly string[],
  now: number,
  { workedOn, releases = [], lanes = [] }: FilterContext = {},
): boolean {
  const any = (value: string) => values.includes(value);
  switch (field) {
    case 'assignee':
      return any(issue.assigneeId ?? NONE);
    case 'project':
      return any(issue.projectKey);
    case 'epic':
      return any(issue.epic?.key ?? NONE);
    case 'status':
      return any(lower(issue.status.name));
    case 'type':
      return any(lower(issue.type));
    case 'release':
      return (
        (issue.fixVersions?.length ? issue.fixVersions.some(any) : any(NONE)) ||
        values.some((value) =>
          matchesReleaseWhen(issue, value, releases, lanes, now),
        )
      );
    case 'priority':
      return any(issue.priority ? lower(issue.priority) : NONE);
    case 'reporter':
      return any(issue.reporter?.id ?? NONE);
    case 'links':
      return values.some((value) => matchesLinks(issue, value));
    case 'updated':
    case 'created': {
      const at = field === 'updated' ? issue.updatedAt : issue.createdAt;
      return values.some((value) =>
        value === 'stale'
          ? at < now - 30 * DAY_MS
          : at >= now - recentDays(value) * DAY_MS,
      );
    }
    case 'worked':
      return values.some(
        (value) =>
          workedOn?.[value as WorkedOnWindow]?.includes(issue.key) ?? false,
      );
    case 'due': {
      const today = isoDate(new Date(now));
      return values.some((value) => matchesDue(issue, value, today));
    }
    case 'pr':
      return values.some((value) =>
        value === 'yes' ? !!issue.pullRequest : !issue.pullRequest,
      );
  }
}

/** The issues every chosen field lets through (each, any of its values). */
export function filterIssues<T extends Issue>(
  issues: readonly T[],
  filters: IssueFilters,
  now: number,
  context?: FilterContext,
): T[] {
  const active = Object.entries(filters).filter(
    (entry): entry is [FilterField, string[]] => !!entry[1]?.length,
  );
  if (active.length === 0) return [...issues];
  return issues.filter((issue) =>
    active.every(([field, values]) =>
      matchesField(issue, field, values, now, context),
    ),
  );
}

/**
 * A field's values with one toggled: off when it's there, else on (in place
 * of the value for a field that takes one, a date window).
 */
export function toggledValues(
  field: FilterField,
  now: readonly string[],
  value: string,
): string[] {
  if (now.includes(value)) return now.filter((other) => other !== value);
  const single = FILTER_FIELDS.find((info) => info.field === field)?.single;
  return single ? [value] : [...now, value];
}

/** A field's name, as menus and undo say it ("Status", "Assignee"). */
export const fieldLabel = (field: FilterField) =>
  field === 'assignee'
    ? 'Assignee'
    : (FILTER_FIELDS.find((info) => info.field === field)?.label ?? field);

/** Every view's filters (store `issues.filters`), by view id (`epic:ONE-12`, `my-work`). */
export type FiltersByView = Record<string, IssueFilters>;

/** Coerces untrusted input (stored JSON, IPC) into a view's filters. */
export function normalizeFilters(value: unknown): IssueFilters {
  const input = (value ?? {}) as Record<string, unknown>;
  const fields: FilterField[] = [
    'assignee',
    ...FILTER_FIELDS.map((info) => info.field),
  ];
  const filters: IssueFilters = {};
  for (const field of fields) {
    const values = input[field];
    if (!Array.isArray(values)) continue;
    const kept = values.filter(
      (item): item is string => typeof item === 'string',
    );
    if (kept.length > 0) filters[field] = kept;
  }
  return filters;
}

/**
 * What a filter bar filters when it isn't issues (the Releases calendar's
 * releases): its fields, their choices and what it counts.
 */
export interface FilterSubject {
  /** `release`, as the count and the menu's name say it. */
  noun: string;
  fields: readonly FilterFieldInfo[];
  choicesOf: (field: FilterField) => FilterChoice[];
}

/** A value a field's picker offers, and how many of the issues have it. */
export interface FilterChoice {
  id: string;
  label: string;
  count: number;
  /** What leads it: a status, a type, a priority, a face, an epic's colour. */
  status?: StatusKind;
  epic?: EpicTone;
  type?: string;
  priority?: string;
  person?: Face;
  /** A project: the sidebar's board icon. */
  project?: true;
  /**
   * A release's standing (shipped, left behind, current, next), its mark
   * and its day, and how many of its issues here are done.
   */
  release?: {
    standing: ReleaseStanding;
    place: ReleasePlace;
    date: string | null;
    done: number;
  };
  /**
   * A release's mark on what isn't one release: Upcoming, Next release and
   * Late have theirs; No release `null` (a muted dot).
   */
  releaseMark?: Readonly<ReleasePlace> | null;
}

/**
 * The choices an issue gives a field whose choices come from its issues:
 * one, or one per fix version.
 */
function issueChoices(
  issue: Issue,
  field: FilterField,
  names: ReadonlyMap<string, string>,
): Omit<FilterChoice, 'count'>[] {
  if (field === 'release') {
    return issue.fixVersions?.length
      ? [...new Set(issue.fixVersions)].map((name) => ({
          id: name,
          label: name,
        }))
      : [{ id: NONE, label: 'No release', releaseMark: null }];
  }
  return [issueChoice(issue, field, names)];
}

/** The one choice an issue gives a field with one value per issue. */
function issueChoice(
  issue: Issue,
  field: FilterField,
  names: ReadonlyMap<string, string>,
): Omit<FilterChoice, 'count'> {
  switch (field) {
    case 'project':
      return {
        id: issue.projectKey,
        label: names.get(issue.projectKey) ?? issue.projectKey,
        project: true,
      };
    case 'epic':
      return issue.epic
        ? {
            id: issue.epic.key,
            label: issue.epic.summary || issue.epic.key,
            epic: epicTone(issue.epic.key),
          }
        : { id: NONE, label: 'No epic' };
    case 'status':
      return {
        id: lower(issue.status.name),
        label: issue.status.name,
        status: statusKind(issue.status),
      };
    case 'type':
      return { id: lower(issue.type), label: issue.type, type: issue.type };
    case 'priority':
      return issue.priority
        ? {
            id: lower(issue.priority),
            label: issue.priority,
            priority: issue.priority,
          }
        : { id: NONE, label: 'No priority' };
    default:
      return issue.reporter
        ? {
            id: issue.reporter.id,
            label: issue.reporter.name,
            person: issue.reporter,
          }
        : { id: NONE, label: 'No reporter' };
  }
}

/**
 * What a field's picker lists, from the issues it filters: their statuses
 * in workflow order, releases by name (`4.9` before `4.12`), projects,
 * types, priorities and reporters by how many have each (none last), or the
 * field's fixed choices; each with its count.
 * `projects`: the browsable projects, whose names label the projects (else
 * their keys); `context`: what Worked on counts, and Release's Upcoming,
 * Next and Late (first, with the upcoming releases given).
 */
export function filterChoices(
  issues: readonly Issue[],
  field: FilterField,
  now: number,
  projects: readonly ProjectRef[] = [],
  context?: FilterContext,
): FilterChoice[] {
  const counted = <T extends { id: string; label: string }>(choice: T) => ({
    ...choice,
    count: issues.filter((issue) =>
      matchesField(issue, field, [choice.id], now, context),
    ).length,
  });
  const fixed = FIXED_CHOICES[field];
  if (fixed) return fixed.map(counted);
  const names = new Map(projects.map((project) => [project.key, project.name]));
  const found = new Map<string, FilterChoice & { sample: Issue }>();
  for (const issue of issues) {
    for (const choice of issueChoices(issue, field, names)) {
      const seen = found.get(choice.id);
      if (seen) seen.count += 1;
      else found.set(choice.id, { ...choice, count: 1, sample: issue });
    }
  }
  const list = [...found.values()].map((choice) => {
    if (field !== 'release' || choice.id === NONE) return choice;
    const stands = releaseStanding(
      choice.id,
      context?.releases,
      context?.lanes,
      now,
    );
    if (!stands) return choice;
    const done = issues.filter(
      (issue) =>
        issue.status.category === 'done' &&
        issue.fixVersions?.includes(choice.id),
    ).length;
    return { ...choice, release: { ...stands, done } };
  });
  // Releases by standing (now, to come, then the past), then by version:
  // the past's newest first, the closest to now on top in each.
  const standingOf = (choice: FilterChoice) =>
    choice.release ? RELEASE_STANDINGS.indexOf(choice.release.standing) : -1;
  const byVersion = (a: FilterChoice, b: FilterChoice) => {
    const order = a.label.localeCompare(b.label, undefined, { numeric: true });
    return a.release?.standing === 'shipped' ? -order : order;
  };
  const when =
    field === 'release' && context?.releases
      ? RELEASE_WHEN_CHOICES.map(counted)
      : [];
  list.sort((a, b) =>
    field === 'status'
      ? compareStatus(a.sample, b.sample)
      : Number(a.id === NONE) - Number(b.id === NONE) ||
        (field === 'release'
          ? standingOf(a) - standingOf(b) || byVersion(a, b)
          : b.count - a.count || a.label.localeCompare(b.label)),
  );
  return [...when, ...list.map(({ sample: _sample, ...choice }) => choice)];
}

/** What a chip says it filters by: its values' labels, from the choices. */
export function chosenLabels(
  field: FilterField,
  values: readonly string[],
  choices: readonly FilterChoice[],
): string[] {
  return values.map(
    (value) =>
      choices.find((choice) => choice.id === value)?.label ??
      FIXED_CHOICES[field]?.find((choice) => choice.id === value)?.label ??
      RELEASE_WHEN_CHOICES.find((choice) => choice.id === value)?.label ??
      value,
  );
}
