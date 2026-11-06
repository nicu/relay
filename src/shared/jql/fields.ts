// The issue fields JQL names, as Relay stores them: the field model the
// JQL parser checks operators against, the planner (main/db/jql-plan.ts)
// compiles to SQL, and rollups (docs/plans/notion-obsidian.md § 6) will
// add up. Each names the `issue-search.ts` operator it stands for, so
// `status = Done` and `status:done` are one engine's two spellings.

import type { SearchOperatorName } from '../issue-search';
import type { JqlOperator } from './ast';

/** A field's canonical id. */
export type JqlFieldId =
  | 'project'
  | 'key'
  | 'id'
  | 'summary'
  | 'description'
  | 'comment'
  | 'text'
  | 'status'
  | 'statusCategory'
  | 'issuetype'
  | 'priority'
  | 'resolution'
  | 'assignee'
  | 'reporter'
  | 'watcher'
  | 'worklogAuthor'
  | 'labels'
  | 'component'
  | 'fixVersion'
  | 'parent'
  | 'epic'
  | 'created'
  | 'updated'
  | 'resolved'
  | 'due'
  | 'startDate'
  | 'points'
  | 'sprint'
  | 'attachments'
  | 'rank';

/**
 * How a field's values read and compare: words (`text`), a key, a name
 * (`status`), a person, a list of names (`labels`), an issue (`parent`),
 * a moment (`created`), a day (`due`), a number, a sprint, or only whether
 * it's set (`attachments`).
 */
export type JqlFieldType =
  | 'text'
  | 'key'
  | 'id'
  | 'project'
  | 'name'
  | 'person'
  | 'list'
  | 'issue'
  | 'date'
  | 'day'
  | 'number'
  | 'sprint'
  | 'presence'
  | 'order';

export interface JqlFieldSpec {
  id: JqlFieldId;
  /** What JQL calls it, lower case; the first is how it's written back. */
  names: readonly string[];
  /** What a column or rollup is headed ("Fix versions"). */
  label: string;
  type: JqlFieldType;
  /** The search operator (`status:`) that finds the same, if one does. */
  operator?: SearchOperatorName;
  /**
   * A custom field on the site (story points, sprint, start date): only
   * answerable once the site's fields are known.
   */
  custom?: boolean;
  /** Only sorts (`rank`): no clause takes it. */
  sortOnly?: boolean;
}

/** Every field Relay can answer, in the order help lists them. */
export const JQL_FIELDS: readonly JqlFieldSpec[] = [
  {
    id: 'project',
    names: ['project'],
    label: 'Project',
    type: 'project',
    operator: 'project',
  },
  { id: 'key', names: ['key', 'issuekey', 'issue'], label: 'Key', type: 'key' },
  { id: 'id', names: ['id'], label: 'Id', type: 'id' },
  {
    id: 'summary',
    names: ['summary', 'title'],
    label: 'Summary',
    type: 'text',
    operator: 'summary',
  },
  {
    id: 'description',
    names: ['description'],
    label: 'Description',
    type: 'text',
    operator: 'description',
  },
  {
    id: 'comment',
    names: ['comment'],
    label: 'Comments',
    type: 'text',
    operator: 'comment',
  },
  { id: 'text', names: ['text'], label: 'Text', type: 'text' },
  {
    id: 'status',
    names: ['status'],
    label: 'Status',
    type: 'name',
    operator: 'status',
  },
  {
    id: 'statusCategory',
    names: ['statuscategory'],
    label: 'Status category',
    type: 'name',
    operator: 'is',
  },
  {
    id: 'issuetype',
    names: ['issuetype', 'type'],
    label: 'Type',
    type: 'name',
    operator: 'type',
  },
  {
    id: 'priority',
    names: ['priority'],
    label: 'Priority',
    type: 'name',
    operator: 'priority',
  },
  {
    id: 'resolution',
    names: ['resolution'],
    label: 'Resolution',
    type: 'name',
  },
  {
    id: 'assignee',
    names: ['assignee'],
    label: 'Assignee',
    type: 'person',
    operator: 'assignee',
  },
  {
    id: 'reporter',
    names: ['reporter'],
    label: 'Reporter',
    type: 'person',
    operator: 'reporter',
  },
  { id: 'watcher', names: ['watcher'], label: 'Watcher', type: 'person' },
  {
    id: 'worklogAuthor',
    names: ['worklogauthor'],
    label: 'Work logged by',
    type: 'person',
  },
  {
    id: 'labels',
    names: ['labels', 'label'],
    label: 'Labels',
    type: 'list',
    operator: 'label',
  },
  {
    id: 'component',
    names: ['component', 'components'],
    label: 'Components',
    type: 'list',
    operator: 'component',
  },
  {
    id: 'fixVersion',
    names: ['fixversion', 'fixversions'],
    label: 'Fix versions',
    type: 'list',
    operator: 'version',
  },
  {
    id: 'parent',
    names: ['parent'],
    label: 'Parent',
    type: 'issue',
    operator: 'parent',
  },
  {
    id: 'epic',
    names: ['epic link', 'epic', 'parentepic'],
    label: 'Epic',
    type: 'issue',
    operator: 'epic',
  },
  {
    id: 'created',
    names: ['created', 'createddate'],
    label: 'Created',
    type: 'date',
    operator: 'created',
  },
  {
    id: 'updated',
    names: ['updated', 'updateddate'],
    label: 'Updated',
    type: 'date',
    operator: 'updated',
  },
  {
    id: 'resolved',
    names: ['resolved', 'resolutiondate'],
    label: 'Resolved',
    type: 'date',
    operator: 'resolved',
  },
  {
    id: 'due',
    names: ['due', 'duedate'],
    label: 'Due',
    type: 'day',
    operator: 'due',
  },
  {
    id: 'startDate',
    names: ['start date', 'startdate'],
    label: 'Start date',
    type: 'day',
    custom: true,
  },
  {
    id: 'points',
    names: [
      'story points',
      'story point estimate',
      'storypoints',
      'story point',
    ],
    label: 'Points',
    type: 'number',
    custom: true,
  },
  {
    id: 'sprint',
    names: ['sprint'],
    label: 'Sprint',
    type: 'sprint',
    custom: true,
  },
  {
    id: 'attachments',
    names: ['attachments', 'attachment'],
    label: 'Attachments',
    type: 'presence',
  },
  { id: 'rank', names: ['rank'], label: 'Rank', type: 'order', sortOnly: true },
];

/**
 * Fields Jira has that Relay doesn't store: a clause on one is asked of
 * Jira (`partial`), named so the reason says it.
 */
export const JIRA_ONLY_FIELDS: ReadonlySet<string> = new Set([
  'affectedversion',
  'creator',
  'environment',
  'votes',
  'voter',
  'lastviewed',
  'level',
  'originalestimate',
  'remainingestimate',
  'timespent',
  'worklogcomment',
  'worklogdate',
  'issuelinktype',
  'filter',
  'request',
  'category',
  'subtasks',
  'team',
  'organizations',
]);

const BY_NAME = new Map<string, JqlFieldSpec>(
  JQL_FIELDS.flatMap((spec) => spec.names.map((name) => [name, spec] as const)),
);

/** The field a written name stands for (any case, `"Epic Link"` too). */
export function jqlField(name: string): JqlFieldSpec | undefined {
  return BY_NAME.get(name.trim().toLowerCase().replace(/\s+/g, ' '));
}

/** The field a search operator stands for in JQL. */
export function jqlFieldOf(
  operator: SearchOperatorName,
): JqlFieldSpec | undefined {
  return JQL_FIELDS.find((spec) => spec.operator === operator);
}

const EQUALITY: JqlOperator[] = ['=', '!=', 'in', 'not in'];
const EMPTINESS: JqlOperator[] = ['is', 'is not'];
const ORDERING: JqlOperator[] = ['>', '>=', '<', '<='];

/** What each type of field takes, as Jira allows it. */
const OPERATORS: Record<JqlFieldType, readonly JqlOperator[]> = {
  text: ['~', '!~', ...EMPTINESS],
  key: [...EQUALITY, ...ORDERING],
  id: [...EQUALITY, ...ORDERING],
  project: [...EQUALITY, ...EMPTINESS],
  name: [...EQUALITY, ...EMPTINESS],
  person: [...EQUALITY, ...EMPTINESS],
  list: [...EQUALITY, ...EMPTINESS],
  issue: [...EQUALITY, ...EMPTINESS],
  date: [...EQUALITY, ...ORDERING, ...EMPTINESS],
  day: [...EQUALITY, ...ORDERING, ...EMPTINESS],
  number: [...EQUALITY, ...ORDERING, ...EMPTINESS],
  sprint: [...EQUALITY, ...EMPTINESS],
  presence: EMPTINESS,
  order: [],
};

/**
 * Whether a field takes an operator. History operators (`was`, `changed`)
 * always pass: only Jira answers them, and judges them.
 */
export function jqlTakes(spec: JqlFieldSpec, operator: JqlOperator): boolean {
  if (operator.startsWith('was') || operator === 'changed') return true;
  // Priority orders by its rank in Jira (`priority > Low`).
  if (spec.id === 'priority' && ORDERING.includes(operator)) return true;
  return OPERATORS[spec.type].includes(operator);
}

/** A status category as JQL names it (`"In Progress"`, `done`, `4`), as stored. */
export function jqlStatusCategory(
  value: string,
): 'new' | 'indeterminate' | 'done' | null {
  switch (value.trim().toLowerCase()) {
    case 'to do':
    case 'todo':
    case 'new':
    case '2':
      return 'new';
    case 'in progress':
    case 'indeterminate':
    case '4':
      return 'indeterminate';
    case 'done':
    case 'complete':
    case '3':
      return 'done';
    default:
      return null;
  }
}
