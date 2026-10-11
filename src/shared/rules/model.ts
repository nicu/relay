// Rules: plain data that decides what reaches Needs me (docs/rules.md).
// Shared by main (the engine, storage, import/export) and the renderer (the
// editor). Nothing here runs a rule; it only describes one.

/** A status as a rule stores it: matched by id, shown by name. */
export interface StatusRef {
  id: string;
  name: string;
  /** Where the picker found it; informational. */
  projectKey?: string;
}

/** A person: the current user (`me`) or a Jira account. */
export type UserRef = { id: 'me' } | { id: string; name: string };

export const ME: UserRef = { id: 'me' };

export type Trigger =
  /** An event arrived from Jira. */
  | { type: 'change' }
  /** After each sync. */
  | { type: 'sync' }
  /** ⌘K; later the Runs tab and MCP. */
  | { type: 'demand' }
  /** At `at` (HH:MM, local) on the given weekdays (0 = Sunday). */
  | { type: 'schedule'; days: number[]; at: string };

export type TriggerType = Trigger['type'];

/** What a rule looks at: an issue (an event on it, or its state), or a workday. */
export type RuleSubject = 'issue' | 'day';

/** The kinds of change an event can be. */
export type ChangeKind =
  | 'status'
  | 'comment'
  | 'mention'
  | 'assigned'
  | 'created'
  | 'link'
  | 'field';

export type FieldKey =
  // The event (issue rules on `change` only)
  | 'change'
  | 'statusFrom'
  | 'statusTo'
  | 'changedBy'
  // The issue's current state
  | 'status'
  | 'statusCategory'
  | 'assignee'
  | 'reporter'
  | 'watching'
  | 'label'
  | 'epic'
  | 'fixVersion'
  | 'component'
  | 'priority'
  | 'issueType'
  | 'project'
  | 'noUpdateFor'
  | 'testInstructions'
  // A workday
  | 'loggedTime'
  | 'workingDay'
  | 'workingDaysAgo';

export type Op =
  | 'is'
  | 'isNot'
  | 'isEmpty'
  | 'isNotEmpty'
  | 'has'
  | 'hasNot'
  | 'moreThan'
  | 'lessThan';

/**
 * A condition's value, by field kind: statuses and users are lists ("any
 * of"), text fields are string lists, durations are hours, booleans are
 * `true`. Empty-checks carry no value.
 */
export type ConditionValue =
  | StatusRef[]
  | UserRef[]
  | string[]
  | number
  | boolean
  | null;

export interface ConditionRow {
  field: FieldKey;
  op: Op;
  value: ConditionValue;
}

export type Match = 'all' | 'any';

/** A group: one row in the editor, one level deep. */
export interface ConditionGroup {
  match: Match;
  conditions: ConditionRow[];
}

export type Condition = ConditionRow | ConditionGroup;

export const isGroup = (condition: Condition): condition is ConditionGroup =>
  'conditions' in condition;

export type Action =
  // Level
  | { do: 'needs_me'; reason: string }
  | { do: 'hide' }
  // Side effects
  | { do: 'notify'; title: string; body?: string }
  | { do: 'snooze'; hours: number }
  | { do: 'mark_read' }
  | { do: 'run_rule'; rule: string }
  | { do: 'stop' }
  // Agent
  | { do: 'agent'; prompt: string; output: 'suggestion' | 'draft_comment' }
  // Jira: ask first until Jira writes exist
  | { do: 'transition'; to: StatusRef | null; askFirst: boolean }
  | { do: 'comment'; text: string; askFirst: boolean }
  | { do: 'set_field'; field: string; value: string; askFirst: boolean }
  | { do: 'add_to_release'; version: string; askFirst: boolean };

export type ActionKind = Action['do'];

export const JIRA_ACTIONS: ActionKind[] = [
  'transition',
  'comment',
  'set_field',
  'add_to_release',
];

export interface RuleOptions {
  askBeforeJira: boolean;
  oncePerIssuePerEvent: boolean;
  stopOnMatch: boolean;
}

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  /** Set on built-in rules: which one, for Reset to default. */
  builtIn?: string;
  subject: RuleSubject;
  on: Trigger[];
  if: { match: Match; conditions: Condition[] };
  then: Action[];
  options: RuleOptions;
  /** Why the engine turned it off (an unknown status after import). */
  problem?: string;
}

/** The list filter, from the rule's strongest action. */
export type RuleKind = 'needs_me' | 'hide' | 'act' | 'other';

export function ruleKind(rule: Rule): RuleKind {
  const kinds = rule.then.map((action) => action.do);
  if (kinds.some((kind) => JIRA_ACTIONS.includes(kind))) return 'act';
  if (kinds.includes('needs_me')) return 'needs_me';
  if (kinds.includes('hide')) return 'hide';
  return 'other';
}

/** Does any of the rule's triggers fire for this run? */
export const firesOn = (rule: Rule, type: TriggerType) =>
  rule.on.some((trigger) => trigger.type === type);

/** Every row, groups flattened. */
export function conditionRows(rule: Pick<Rule, 'if'>): ConditionRow[] {
  return rule.if.conditions.flatMap((c) => (isGroup(c) ? c.conditions : [c]));
}

/** Every status a rule names, in conditions and actions. */
export function ruleStatuses(rule: Rule): StatusRef[] {
  const found: StatusRef[] = [];
  for (const row of conditionRows(rule)) {
    if (FIELDS[row.field].kind === 'status' && Array.isArray(row.value)) {
      found.push(...(row.value as StatusRef[]));
    }
  }
  for (const action of rule.then) {
    if (action.do === 'transition' && action.to) found.push(action.to);
  }
  return found;
}

// ── Fields ────────────────────────────────────────────────────────────────

export type FieldKind =
  | 'change'
  | 'status'
  | 'category'
  | 'user'
  | 'boolean'
  | 'text'
  | 'duration'
  | 'number'
  | 'filled';

export interface FieldSpec {
  label: string;
  kind: FieldKind;
  /** `event`: only on `change`; `issue`: any issue rule; `day`: day rules. */
  scope: 'event' | 'issue' | 'day';
  ops: Op[];
}

export const FIELDS: Record<FieldKey, FieldSpec> = {
  change: {
    label: 'Change',
    kind: 'change',
    scope: 'event',
    ops: ['is', 'isNot'],
  },
  statusFrom: {
    label: 'Status moved from',
    kind: 'status',
    scope: 'event',
    ops: ['is', 'isNot'],
  },
  statusTo: {
    label: 'Status moved to',
    kind: 'status',
    scope: 'event',
    ops: ['is', 'isNot'],
  },
  changedBy: {
    label: 'Changed by',
    kind: 'user',
    scope: 'event',
    ops: ['is', 'isNot'],
  },
  status: {
    label: 'Status',
    kind: 'status',
    scope: 'issue',
    ops: ['is', 'isNot'],
  },
  statusCategory: {
    label: 'Status category',
    kind: 'category',
    scope: 'issue',
    ops: ['is', 'isNot'],
  },
  assignee: {
    label: 'Assignee',
    kind: 'user',
    scope: 'issue',
    ops: ['is', 'isNot', 'isEmpty', 'isNotEmpty'],
  },
  reporter: {
    label: 'Reporter',
    kind: 'user',
    scope: 'issue',
    ops: ['is', 'isNot'],
  },
  watching: {
    label: "I'm watching",
    kind: 'boolean',
    scope: 'issue',
    ops: ['is', 'isNot'],
  },
  label: {
    label: 'Label',
    kind: 'text',
    scope: 'issue',
    ops: ['has', 'hasNot', 'isEmpty', 'isNotEmpty'],
  },
  epic: {
    label: 'Epic',
    kind: 'text',
    scope: 'issue',
    ops: ['is', 'isNot', 'isEmpty', 'isNotEmpty'],
  },
  fixVersion: {
    label: 'Fix version',
    kind: 'text',
    scope: 'issue',
    ops: ['has', 'hasNot', 'isEmpty', 'isNotEmpty'],
  },
  component: {
    label: 'Component',
    kind: 'text',
    scope: 'issue',
    ops: ['has', 'hasNot', 'isEmpty', 'isNotEmpty'],
  },
  priority: {
    label: 'Priority',
    kind: 'text',
    scope: 'issue',
    ops: ['is', 'isNot'],
  },
  issueType: {
    label: 'Issue type',
    kind: 'text',
    scope: 'issue',
    ops: ['is', 'isNot'],
  },
  project: {
    label: 'Project',
    kind: 'text',
    scope: 'issue',
    ops: ['is', 'isNot'],
  },
  noUpdateFor: {
    label: 'No update for',
    kind: 'duration',
    scope: 'issue',
    ops: ['moreThan', 'lessThan'],
  },
  testInstructions: {
    label: 'Testing instructions',
    kind: 'filled',
    scope: 'issue',
    ops: ['isEmpty', 'isNotEmpty'],
  },
  loggedTime: {
    label: 'Logged time',
    kind: 'duration',
    scope: 'day',
    ops: ['lessThan', 'moreThan'],
  },
  workingDay: {
    label: 'Working day',
    kind: 'boolean',
    scope: 'day',
    ops: ['is', 'isNot'],
  },
  workingDaysAgo: {
    label: 'Working days ago',
    kind: 'number',
    scope: 'day',
    ops: ['lessThan', 'moreThan'],
  },
};

export const OP_LABELS: Record<Op, string> = {
  is: 'is',
  isNot: 'is not',
  isEmpty: 'is empty',
  isNotEmpty: 'is not empty',
  has: 'has',
  hasNot: 'has not',
  moreThan: 'more than',
  lessThan: 'less than',
};

export const CHANGE_LABELS: Record<ChangeKind, string> = {
  status: 'Status change',
  comment: 'Comment',
  mention: 'Mention',
  assigned: 'Assigned to me',
  created: 'Created for me',
  link: 'Linked issue moved',
  field: 'Other field change',
};

export const CATEGORY_LABELS = {
  new: 'To do',
  indeterminate: 'In progress',
  done: 'Done',
} as const;

/** Fields a rule can use, given its subject and whether it runs on change. */
export function fieldsFor(subject: RuleSubject, onChange: boolean) {
  return (Object.keys(FIELDS) as FieldKey[]).filter((key) => {
    const { scope } = FIELDS[key];
    if (subject === 'day') return scope === 'day';
    return scope === 'issue' || (scope === 'event' && onChange);
  });
}

/** The value a fresh row of this field starts with. */
export function emptyValue(field: FieldKey): ConditionValue {
  switch (FIELDS[field].kind) {
    case 'boolean':
      return true;
    case 'duration':
    case 'number':
      return null;
    case 'filled':
      return null;
    default:
      return [];
  }
}

export const needsValue = (op: Op) => op !== 'isEmpty' && op !== 'isNotEmpty';

export const DEFAULT_OPTIONS: RuleOptions = {
  askBeforeJira: true,
  oncePerIssuePerEvent: false,
  stopOnMatch: false,
};
