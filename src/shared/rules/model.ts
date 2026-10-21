// Rules: plain data that decides what reaches Inbox (docs/rules.md).
// Shared by main (the engine, storage, import/export) and the renderer (the
// editor). Nothing here runs a rule; it only describes one.

import type { ConversationScope } from '../conversations';
import { ROLE_LABELS } from '../involvement';

/**
 * A status as a rule stores it: matched by id, shown by name. An empty id
 * matches by name: the picker saves that when one name is several statuses
 * (team-managed projects each have their own).
 */
export interface StatusRef {
  id: string;
  name: string;
  /** Where the picker found it; informational. */
  projectKey?: string;
}

/** Same status: by id when both have one, else by name (any case). */
export function sameStatus(a: StatusRef, b: StatusRef) {
  return a.id && b.id
    ? a.id === b.id
    : a.name.toLowerCase() === b.name.toLowerCase();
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

/** The kinds of change an event can be; `any` matches every kind. */
export type ChangeKind =
  | 'any'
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
  | 'assignedTo'
  | 'field'
  | 'changedBy'
  // The issue's current state
  | 'issue'
  | 'status'
  | 'statusCategory'
  | 'role'
  | 'assignee'
  | 'reporter'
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

/** A list of conditions under one All / Any. */
export interface Conditions {
  match: Match;
  conditions: Condition[];
}

/**
 * Where a condition lives: `event` is What happened (On change rules only),
 * `if` is On issues where (On change) or If (every other rule).
 */
export type ConditionBlock = 'event' | 'if';

export const isGroup = (condition: Condition): condition is ConditionGroup =>
  'conditions' in condition;

export type Action =
  // Level
  | { do: 'needs_me'; reason: string }
  | { do: 'hide' }
  /**
   * The event clears its issue's item: what came before it leaves Inbox,
   * as Done would. Inbox wins over it (On change rules only).
   */
  | { do: 'clear' }
  // Side effects
  | { do: 'notify'; title: string; body?: string }
  | { do: 'snooze'; hours: number }
  | { do: 'mark_read' }
  | { do: 'run_rule'; rule: string }
  | { do: 'stop' }
  /**
   * Ask the Assistant: runs a recipe in the background; its draft waits in
   * the conversation and an Inbox item says it's ready. Never posts. Without
   * `scope` it runs on each matched issue; with one, once per run as a
   * general conversation (`issues` with no keys: the issues the run matched).
   */
  | {
      do: 'assistant';
      recipeId: string;
      /** The recipe's name when picked, shown if it's gone. */
      recipeName: string;
      scope?: ConversationScope;
    }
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
  /** Jira actions ask first (only rules with a Jira action use it). */
  askBeforeJira: boolean;
  stopOnMatch: boolean;
  /**
   * Saving (or creating) the rule also re-decides stored events, as Apply
   * rules to existing events does; otherwise it applies to new ones only.
   */
  applyToExisting: boolean;
}

/**
 * When a rule turns itself off (docs/rules.md › Options): after its first
 * match, once its issue is done (rules with Issue is only), or on a date
 * (ISO, local). Absent: never.
 */
export type RuleEnds = { after: 'match' } | { after: 'done' } | { on: string };

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  /** Set on built-in rules: which one, for Reset to default. */
  builtIn?: string;
  subject: RuleSubject;
  on: Trigger[];
  /**
   * What happened: which events count. Used on On change issue rules, where
   * it needs at least one row; `any` is the explicit "every change".
   */
  event: Conditions;
  /** On issues where (On change rules, may be empty), else If. */
  if: Conditions;
  then: Action[];
  options: RuleOptions;
  /** Why the engine turned it off (an unknown status after import). */
  problem?: string;
  /** When it turns itself off; absent: never. */
  ends?: RuleEnds;
  /** When it ended (epoch ms): set as it turns itself off, cleared when turned on. */
  endedAt?: number;
}

/** The list filter, from the rule's strongest action. */
export type RuleKind = 'needs_me' | 'hide' | 'act' | 'other';

/** Does the rule change Jira (so "Ask before changing Jira" applies)? */
export const changesJira = (rule: Pick<Rule, 'then'>) =>
  rule.then.some((action) => JIRA_ACTIONS.includes(action.do));

export function ruleKind(rule: Rule): RuleKind {
  const kinds = rule.then.map((action) => action.do);
  if (kinds.some((kind) => JIRA_ACTIONS.includes(kind))) return 'act';
  if (kinds.includes('needs_me')) return 'needs_me';
  if (kinds.includes('hide') || kinds.includes('clear')) return 'hide';
  return 'other';
}

/** Does any of the rule's triggers fire for this run? */
export const firesOn = (rule: Rule, type: TriggerType) =>
  rule.on.some((trigger) => trigger.type === type);

/** Does the rule look at events (an On change issue rule), or at state? */
export const isEventRule = (rule: Pick<Rule, 'subject' | 'on'>) =>
  rule.subject === 'issue' && rule.on.some((t) => t.type === 'change');

/** The blocks a rule uses: What happened and On issues where, or just If. */
export const ruleBlocks = (
  rule: Pick<Rule, 'subject' | 'on'>,
): ConditionBlock[] => (isEventRule(rule) ? ['event', 'if'] : ['if']);

/** Every row in the blocks the rule uses, groups flattened. */
export function conditionRows(
  rule: Pick<Rule, 'subject' | 'on' | 'event' | 'if'>,
): ConditionRow[] {
  return ruleBlocks(rule).flatMap((block) =>
    rule[block].conditions.flatMap((c) => (isGroup(c) ? c.conditions : [c])),
  );
}

/**
 * The issues a rule is for (docs/rules.md › Rules for specific issues): the
 * keys of its _Issue is_ rows at the top level of On issues where (If), when
 * every row there must hold. Empty: a general rule.
 */
export function ruleIssueKeys(rule: Pick<Rule, 'subject' | 'if'>): string[] {
  if (rule.subject !== 'issue') return [];
  const { match, conditions } = rule.if;
  if (match === 'any' && conditions.length > 1) return [];
  const keys = conditions.flatMap((c) =>
    !isGroup(c) &&
    c.field === 'issue' &&
    c.op === 'is' &&
    Array.isArray(c.value)
      ? (c.value as string[])
      : [],
  );
  return [...new Set(keys)];
}

/** A rule for specific issues: listed under For specific issues. */
export const isForIssues = (rule: Pick<Rule, 'subject' | 'if'>) =>
  ruleIssueKeys(rule).length > 0;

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
  | 'role'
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
    label: 'The change',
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
  assignedTo: {
    label: 'New assignee',
    kind: 'user',
    scope: 'event',
    ops: ['is', 'isNot'],
  },
  field: {
    label: 'Field',
    kind: 'text',
    scope: 'event',
    ops: ['is', 'isNot'],
  },
  issue: {
    label: 'Issue',
    kind: 'text',
    scope: 'issue',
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
  role: {
    label: 'My role',
    kind: 'role',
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
  any: 'Any change',
  status: 'Status change',
  comment: 'Comment',
  mention: 'Mention',
  assigned: 'Assigned to me',
  created: 'Created assigned to me',
  link: 'Linked issue moved',
  field: 'Other field change',
};

export { ROLE_LABELS };

export const CATEGORY_LABELS = {
  new: 'To do',
  indeterminate: 'In progress',
  done: 'Done',
} as const;

/** The fields a block offers: event fields in What happened, the subject's in If. */
export function fieldsFor(subject: RuleSubject, block: ConditionBlock) {
  const scope =
    subject === 'day' ? 'day' : block === 'event' ? 'event' : 'issue';
  return (Object.keys(FIELDS) as FieldKey[]).filter(
    (key) => FIELDS[key].scope === scope,
  );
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
  stopOnMatch: false,
  applyToExisting: false,
};
