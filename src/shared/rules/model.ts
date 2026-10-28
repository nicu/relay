// Rules: plain data that decides what reaches Inbox (docs/rules.md).
// Shared by main (the engine, storage, import/export) and the renderer (the
// editor). Nothing here runs a rule; it only describes one.

import type { WorkScope } from '../conversations';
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

/**
 * When a rule runs, and so what it looks at (docs/rules.md › Model). One
 * choice decides its blocks, fields, actions and options.
 */
export type RuleWhen =
  /** When something changes: each new event, and the issue it's on. */
  | { kind: 'change' }
  /** While an issue is…: each involved issue's state, after each sync. */
  | { kind: 'state' }
  /** Each workday: recent workdays (logged time), after each sync. */
  | { kind: 'day' }
  /**
   * Every … at …: at `at` (HH:MM, local) on the given weekdays (0 = Sunday),
   * the issues matching then, together.
   */
  | { kind: 'summary'; days: number[]; at: string }
  /**
   * When mail arrives: each new message's envelope in a watched folder
   * (an intake rule, docs/plans/email.md › Intake rules). Its one action,
   * Analyse, decides which messages Relay reads at all.
   */
  | { kind: 'mail' }
  /**
   * When mail is read: each message intake picked, once analysed (an Inbox
   * rule on mail, docs/plans/email.md › Rules and Inbox). Its envelope, the
   * analyzer's signals and the thread's links; Inbox puts the thread there.
   */
  | { kind: 'message' };

export type WhenKind = RuleWhen['kind'];

export const WHEN_KINDS: WhenKind[] = [
  'change',
  'state',
  'day',
  'summary',
  'mail',
  'message',
];

/** Weekdays at 09:00: a new summary rule's slot. */
export const DEFAULT_SUMMARY: RuleWhen = {
  kind: 'summary',
  days: [1, 2, 3, 4, 5],
  at: '09:00',
};

/** A fresh `when` of this kind (a summary keeps the given slot, if any). */
export const whenOf = (kind: WhenKind, from?: RuleWhen): RuleWhen =>
  kind === 'summary'
    ? from?.kind === 'summary'
      ? from
      : DEFAULT_SUMMARY
    : { kind };

/** The kinds of change an event can be; `any` matches every kind. */
export type ChangeKind =
  | 'any'
  | 'status'
  | 'comment'
  | 'mention'
  | 'assigned'
  | 'created'
  /**
   * An assignee change away from the user (stored as a `field` change of
   * `assignee` whose `fromId` is the user): also a `field` change.
   */
  | 'unassigned'
  | 'link'
  | 'field';

export type FieldKey =
  // The event (change rules only)
  | 'change'
  | 'statusFrom'
  | 'statusTo'
  | 'linkRelation'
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
  | 'noUpdateDays'
  | 'testInstructions'
  // A workday
  | 'loggedTime'
  | 'workingDay'
  | 'workingDaysAgo'
  // A mail's envelope (intake rules)
  | 'mailFolder'
  | 'mailFrom'
  | 'mailFromDomain'
  | 'mailTo'
  | 'mailCc'
  | 'mailSubject'
  // What the analyzer read in a text (comment events and mail)
  | 'actionRequired'
  | 'urgency'
  | 'tone'
  | 'due'
  | 'references'
  // A mail's thread (message rules)
  | 'linkedIssue';

export type Op =
  | 'is'
  | 'isNot'
  | 'isEmpty'
  | 'isNotEmpty'
  | 'has'
  | 'hasNot'
  | 'moreThan'
  | 'lessThan'
  /** Text holds the value, ignoring case. */
  | 'contains'
  /** Text holds none of the values, ignoring case. */
  | 'notContains'
  /** Text begins with one of the values, ignoring case. */
  | 'startsWith'
  /** Text begins with none of the values. */
  | 'notStartsWith'
  /** Text ends with one of the values, ignoring case. */
  | 'endsWith'
  /** Text ends with none of the values. */
  | 'notEndsWith'
  /** Text is the glob (`*` any run, `?` one character; shared/rules/glob.ts), ignoring case. */
  | 'matches'
  /** Text is none of the globs. */
  | 'notMatches'
  /** A day within this many working days from today, today included (0: today or before). */
  | 'within'
  /** A day before today. */
  | 'overdue';

/**
 * Logged time's other value: the length of a working day, from Settings ›
 * Region (working hours less the break), read when the rule runs.
 */
export const WORKDAY = 'workday';

/**
 * A condition's value, by field kind: statuses and users are lists ("any
 * of"), text fields are string lists, durations are hours (logged time may
 * be `WORKDAY` instead), days are working days, booleans are `true`.
 * Empty-checks carry no value.
 */
export type ConditionValue =
  | StatusRef[]
  | UserRef[]
  | string[]
  | number
  | typeof WORKDAY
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
 * Where a condition lives: `event` is What happened (change rules only),
 * `if` is On issues where (change rules) or If (every other kind).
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
   * as Done would. Inbox wins over it (change rules only).
   */
  | { do: 'clear' }
  // Side effects
  | { do: 'notify'; title: string; body?: string }
  | { do: 'snooze'; hours: number }
  | { do: 'mark_read' }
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
      scope?: WorkScope;
    }
  // Jira: each asks first (an Inbox item) until Jira writes exist
  | { do: 'transition'; to: StatusRef | null }
  | { do: 'comment'; text: string }
  | { do: 'set_field'; field: string; value: string }
  | { do: 'add_to_release'; version: string }
  // Intake (mail rules): Relay reads the message's body
  | { do: 'analyse' }
  /**
   * Message rules: what the mail implies, as a change waiting in Inbox for
   * the user to approve, edit or dismiss (docs/plans/email.md › Proposals).
   * Its text comes from the message alone; nothing changes until approved.
   */
  | ProposeAction;

/** What a message rule proposes. */
export type ProposeKind =
  | 'createIssue'
  | 'comment'
  | 'link'
  | 'move'
  | 'setField';

export const PROPOSE_KINDS: ProposeKind[] = [
  'createIssue',
  'comment',
  'link',
  'move',
  'setField',
];

export const PROPOSE_LABELS: Record<ProposeKind, string> = {
  createIssue: 'Create issue',
  comment: 'Comment',
  link: 'Link',
  move: 'Move',
  setField: 'Set field',
};

export interface ProposeAction {
  do: 'propose';
  kind: ProposeKind;
  /**
   * Create issue: the project (key), the type (by name) and the epic (key);
   * left empty, the thread's references say (the first issue's project and
   * epic, else a referenced epic), and the project's usual type.
   */
  project?: string;
  issueType?: string;
  epic?: string;
  /** Move: the status the linked issue goes to. */
  to?: StatusRef | null;
  /** Set field: which (by name, as Jira shows it) and to what. */
  field?: string;
  value?: string;
}

export type ActionKind = Action['do'];

export const JIRA_ACTIONS: ActionKind[] = [
  'transition',
  'comment',
  'set_field',
  'add_to_release',
];

/**
 * The actions each kind offers (docs/rules.md › Model). Level actions first:
 * Hide and Clear decide an event, so only change rules have them.
 */
export const KIND_ACTIONS: Record<WhenKind, ActionKind[]> = {
  change: [
    'needs_me',
    'hide',
    'clear',
    'notify',
    'snooze',
    'mark_read',
    'assistant',
    ...JIRA_ACTIONS,
  ],
  state: ['needs_me', 'notify', 'snooze', 'assistant', ...JIRA_ACTIONS],
  day: ['needs_me', 'notify', 'snooze', 'assistant'],
  summary: ['needs_me', 'notify', 'assistant'],
  mail: ['analyse'],
  message: ['needs_me', 'notify', 'propose'],
};

export const allowsAction = (kind: WhenKind, action: ActionKind) =>
  KIND_ACTIONS[kind].includes(action);

export interface RuleOptions {
  /** Stop other rules on match: change, mail and message rules only (one subject at a time). */
  stopOnMatch: boolean;
}

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  /** Set on built-in rules: which one, for Reset to default. */
  builtIn?: string;
  when: RuleWhen;
  /**
   * What happened: which events count. Change rules only, where it needs at
   * least one row; `any` is the explicit "every change". Empty otherwise.
   */
  event: Conditions;
  /**
   * On issues where (change rules, may be empty), else If (at least one row;
   * a summary's may be empty: it then runs at every slot, on no issues).
   */
  if: Conditions;
  then: Action[];
  options: RuleOptions;
  /** Why the rule is off until fixed (an unknown status after import, no When). */
  problem?: string;
}

/** The list filter, from the rule's strongest action. */
export type RuleKind = 'needs_me' | 'hide' | 'act' | 'other';

/** Does the rule change Jira (each such action asks first)? */
export const changesJira = (rule: Pick<Rule, 'then'>) =>
  rule.then.some((action) => JIRA_ACTIONS.includes(action.do));

export function ruleKind(rule: Rule): RuleKind {
  const kinds = rule.then.map((action) => action.do);
  if (kinds.some((kind) => JIRA_ACTIONS.includes(kind) || kind === 'propose')) {
    return 'act';
  }
  if (kinds.includes('needs_me')) return 'needs_me';
  if (kinds.includes('hide') || kinds.includes('clear')) return 'hide';
  return 'other';
}

/** Does the rule look at events (a change rule), or at state? */
export const isEventRule = (rule: Pick<Rule, 'when'>) =>
  rule.when.kind === 'change';

/** Does the rule look at workdays rather than issues? */
export const isDayRule = (rule: Pick<Rule, 'when'>) => rule.when.kind === 'day';

/** Does the rule decide which mail Relay reads (an intake rule)? */
export const isMailRule = (rule: Pick<Rule, 'when'>) =>
  rule.when.kind === 'mail';

/** Does the rule put mail in Inbox (a message rule)? */
export const isMessageRule = (rule: Pick<Rule, 'when'>) =>
  rule.when.kind === 'message';

/** Stop other rules on match: change, mail and message rules, one subject at a time. */
export const canStop = (kind: WhenKind) =>
  kind === 'change' || kind === 'mail' || kind === 'message';

/** The blocks a rule uses: What happened and On issues where, or just If. */
export const ruleBlocks = (rule: Pick<Rule, 'when'>): ConditionBlock[] =>
  isEventRule(rule) ? ['event', 'if'] : ['if'];

/** Every row in the blocks the rule uses, groups flattened. */
export function conditionRows(
  rule: Pick<Rule, 'when' | 'event' | 'if'>,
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
export function ruleIssueKeys(rule: Pick<Rule, 'when' | 'if'>): string[] {
  if (isDayRule(rule) || isMailRule(rule) || isMessageRule(rule)) return [];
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
export const isForIssues = (rule: Pick<Rule, 'when' | 'if'>) =>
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
    if ((action.do === 'transition' || action.do === 'propose') && action.to) {
      found.push(action.to);
    }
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
  /** Working days (Settings › Region), a number. */
  | 'days'
  | 'number'
  | 'filled'
  /** One of the analyzer's values (`SIGNAL_VALUES`): yes, high, negative… */
  | 'signal';

export interface FieldSpec {
  label: string;
  kind: FieldKind;
  /**
   * `event`: change rules' What happened; `issue`: issue conditions; `day`:
   * day rules; `mail`: a mail's envelope (intake and message rules);
   * `analysis`: what the analyzer read in a text (comment events in What
   * happened, and message rules); `message`: a mail's thread (message rules).
   */
  scope: 'event' | 'issue' | 'day' | 'mail' | 'analysis' | 'message';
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
  linkRelation: {
    label: 'Link',
    kind: 'text',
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
  noUpdateDays: {
    label: 'No update for',
    kind: 'days',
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
  mailFolder: {
    label: 'Label',
    kind: 'text',
    scope: 'mail',
    ops: [
      'is',
      'isNot',
      'contains',
      'notContains',
      'startsWith',
      'notStartsWith',
      'endsWith',
      'notEndsWith',
      'matches',
      'notMatches',
    ],
  },
  mailFrom: {
    label: 'From',
    kind: 'text',
    scope: 'mail',
    ops: [
      'is',
      'isNot',
      'contains',
      'notContains',
      'startsWith',
      'notStartsWith',
      'endsWith',
      'notEndsWith',
      'matches',
      'notMatches',
    ],
  },
  mailFromDomain: {
    label: 'Sender’s domain',
    kind: 'text',
    scope: 'mail',
    ops: [
      'is',
      'isNot',
      'contains',
      'notContains',
      'startsWith',
      'notStartsWith',
      'endsWith',
      'notEndsWith',
      'matches',
      'notMatches',
    ],
  },
  mailTo: {
    label: 'To',
    kind: 'text',
    scope: 'mail',
    ops: [
      'is',
      'isNot',
      'contains',
      'notContains',
      'startsWith',
      'notStartsWith',
      'endsWith',
      'notEndsWith',
      'matches',
      'notMatches',
    ],
  },
  mailCc: {
    label: 'Cc',
    kind: 'text',
    scope: 'mail',
    ops: [
      'is',
      'isNot',
      'contains',
      'notContains',
      'startsWith',
      'notStartsWith',
      'endsWith',
      'notEndsWith',
      'matches',
      'notMatches',
    ],
  },
  mailSubject: {
    label: 'Subject',
    kind: 'text',
    scope: 'mail',
    ops: [
      'contains',
      'notContains',
      'startsWith',
      'notStartsWith',
      'endsWith',
      'notEndsWith',
      'matches',
      'notMatches',
      'is',
      'isNot',
    ],
  },
  actionRequired: {
    label: 'Action required',
    kind: 'signal',
    scope: 'analysis',
    ops: ['is', 'isNot'],
  },
  urgency: {
    label: 'Urgency',
    kind: 'signal',
    scope: 'analysis',
    ops: ['is', 'isNot'],
  },
  tone: {
    label: 'Tone',
    kind: 'signal',
    scope: 'analysis',
    ops: ['is', 'isNot'],
  },
  due: {
    label: 'Due',
    kind: 'days',
    scope: 'analysis',
    ops: ['within', 'overdue', 'isEmpty', 'isNotEmpty'],
  },
  references: {
    label: 'Mentions',
    kind: 'text',
    scope: 'analysis',
    ops: ['has', 'hasNot', 'isEmpty', 'isNotEmpty'],
  },
  linkedIssue: {
    label: 'Linked issue',
    kind: 'text',
    scope: 'message',
    ops: ['has', 'hasNot', 'isEmpty', 'isNotEmpty'],
  },
};

/**
 * The values a `signal` field offers, as the analyzer names them
 * (shared/analysis/types.ts); `unknown`: too little to tell.
 */
export const SIGNAL_VALUES: Partial<Record<FieldKey, readonly string[]>> = {
  actionRequired: ['yes', 'no', 'unknown'],
  urgency: ['high', 'medium', 'low', 'unknown'],
  tone: ['negative', 'neutral', 'positive', 'unknown'],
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
  contains: 'contains',
  notContains: 'does not contain',
  startsWith: 'starts with',
  notStartsWith: 'does not start with',
  endsWith: 'ends with',
  notEndsWith: 'does not end with',
  matches: 'matches',
  notMatches: 'does not match',
  within: 'within',
  overdue: 'is overdue',
};

export const CHANGE_LABELS: Record<ChangeKind, string> = {
  any: 'Any change',
  status: 'Status change',
  comment: 'Comment',
  mention: 'Mention',
  assigned: 'Assigned to me',
  created: 'Created assigned to me',
  unassigned: 'Unassigned from me',
  link: 'Linked issue moved',
  field: 'Other field change',
};

/**
 * A link as the user's issue reads it (`linkRelation`): Jira's default link
 * types, offered by the editor; a site's own are typed.
 */
export const LINK_RELATIONS = [
  'is blocked by',
  'blocks',
  'relates to',
  'is duplicated by',
  'duplicates',
  'is cloned by',
  'clones',
];

export { ROLE_LABELS };

export const CATEGORY_LABELS = {
  new: 'To do',
  indeterminate: 'In progress',
  done: 'Done',
} as const;

/**
 * The fields a block offers: event fields (and what the analyzer read in a
 * comment) in What happened, day fields on day rules, envelope fields on
 * mail rules, the envelope, the analyzer's and the thread's on message
 * rules, else issue fields. A change bumps its issue's update time, so On
 * issues where has no _No update for_.
 */
export function fieldsFor(kind: WhenKind, block: ConditionBlock) {
  const scopes: FieldSpec['scope'][] =
    kind === 'day' || kind === 'mail'
      ? [kind]
      : kind === 'message'
        ? ['mail', 'analysis', 'message']
        : block === 'event'
          ? ['event', 'analysis']
          : ['issue'];
  return (Object.keys(FIELDS) as FieldKey[]).filter(
    (key) =>
      scopes.includes(FIELDS[key].scope) &&
      !(kind === 'change' && block === 'if' && key === 'noUpdateDays'),
  );
}

/** Can this field be a row in this kind's block? */
export const fitsBlock = (
  kind: WhenKind,
  block: ConditionBlock,
  field: FieldKey,
) => fieldsFor(kind, block).includes(field);

/** The value a fresh row of this field starts with. */
export function emptyValue(field: FieldKey): ConditionValue {
  switch (FIELDS[field].kind) {
    case 'boolean':
      return true;
    case 'duration':
    case 'days':
    case 'number':
      return null;
    case 'filled':
      return null;
    default:
      return [];
  }
}

export const needsValue = (op: Op) =>
  op !== 'isEmpty' && op !== 'isNotEmpty' && op !== 'overdue';

export const DEFAULT_OPTIONS: RuleOptions = {
  stopOnMatch: false,
};

/**
 * The placeholders each kind fills in Notify text (docs/rules.md ›
 * Placeholders), without braces.
 */
export const PLACEHOLDERS: Record<WhenKind, string[]> = {
  change: ['key', 'title', 'actor', 'status.from', 'status.to', 'lastComment'],
  state: ['key', 'title', 'status'],
  day: ['day', 'logged', 'hours'],
  summary: ['count', 'keys'],
  mail: [],
  message: ['from', 'subject'],
};

/**
 * A notification's default title, worded for what the rule looks at: an
 * issue, a workday, or the issues a summary matched.
 */
export const NOTIFY_TITLES: Record<WhenKind, string> = {
  change: '{key} {title}',
  state: '{key} {title}',
  day: '{logged} logged on {day}',
  summary: '{count} matching: {keys}',
  mail: '',
  message: '{from}: {subject}',
};
