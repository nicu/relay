// Rules as words: the list row's sentence, When labels, action summaries.
// Deterministic, built only from the model, so a rule reads the same in the
// list, the editor, ⌘K and exported files.

import { formatDuration, SHORT_DAY_NAMES } from '../calendar';
import type { WorkScope } from '../conversations';
import { isRole, ROLE_LABELS } from '../involvement';
import type { RuleWarning, SaveImpact } from './check';
import {
  CATEGORY_LABELS,
  CHANGE_LABELS,
  conditionRows,
  FIELDS,
  OP_LABELS,
  isEventRule,
  isGroup,
  needsValue,
  ruleIssueKeys,
  type Action,
  type ProposeAction,
  type ChangeKind,
  type ConditionRow,
  type Conditions,
  type Rule,
  type StatusRef,
  type UserRef,
  type WhenKind,
  WORKDAY,
} from './model';

/** A piece of a rule sentence; the presenter styles it by `kind`. */
export interface RuleToken {
  text: string;
  kind:
    | 'word'
    | 'value'
    | 'status'
    | 'needs'
    | 'hide'
    | 'notify'
    | 'agent'
    | 'jira'
    | 'flow';
}

export function scheduleDays(days: number[]) {
  const set = [...days].sort().join();
  if (set === '1,2,3,4,5') return 'weekdays';
  if (set === '0,1,2,3,4,5,6') return 'every day';
  if (set === '0,6') return 'weekends';
  return days.map((d) => SHORT_DAY_NAMES[d]).join(', ');
}

/** A summary's slot: "Weekdays at 9:00". */
export function slotText(days: number[], at: string) {
  const text = `${scheduleDays(days)} at ${at.replace(/^0/, '')}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The editor's When choices: a label and a short description each. */
export const WHEN_CHOICES: Record<
  WhenKind,
  { label: string; description: string }
> = {
  change: {
    label: 'When something changes',
    description: 'Each new change from Jira, and the issue it’s on',
  },
  state: {
    label: 'While an issue is…',
    description: 'Each of your issues as it is now, checked after each sync',
  },
  day: {
    label: 'Each workday',
    description: 'Recent workdays and the time logged on them',
  },
  summary: {
    label: 'Every … at …',
    description: 'At a set time, the issues that match then, together',
  },
  mail: {
    label: 'When mail arrives',
    description:
      'Each new message in the folders you watch: which ones Relay reads',
  },
  message: {
    label: 'When mail is read',
    description:
      'Each message Relay reads, once analysed: which threads reach Inbox',
  },
};

export const userName = (user: UserRef) =>
  user.id === 'me' ? 'me' : (user as { name: string }).name;

const hours = (value: number) =>
  value >= 24 && value % 24 === 0
    ? `${value / 24} ${value === 24 ? 'day' : 'days'}`
    : `${value}h`;

/** "3 working days". */
export const workingDaysText = (value: number) =>
  `${value} working ${value === 1 ? 'day' : 'days'}`;

/**
 * Logged time's working-day value: "a working day", with its length when
 * known ("a working day (9h)").
 */
export const workdayText = (workdayHours?: number) =>
  workdayHours === undefined
    ? 'a working day'
    : `a working day (${Math.round(workdayHours * 100) / 100}h)`;

/** One condition's value, as words. */
export function valueText(row: ConditionRow): string {
  const { kind } = FIELDS[row.field];
  const { value } = row;
  if (!needsValue(row.op)) return '';
  switch (kind) {
    case 'status':
      return (value as StatusRef[]).map((s) => s.name).join(', ');
    case 'user':
      return (value as UserRef[]).map(userName).join(', ');
    case 'change':
      return (value as ChangeKind[]).map((k) => CHANGE_LABELS[k]).join(', ');
    case 'category':
      return (value as (keyof typeof CATEGORY_LABELS)[])
        .map((k) => CATEGORY_LABELS[k] ?? k)
        .join(', ');
    case 'role':
      return (value as string[])
        .filter(isRole)
        .map((r) => ROLE_LABELS[r])
        .join(', ');
    case 'text':
      return (value as string[]).join(', ');
    case 'duration':
      if (value === WORKDAY) return workdayText();
      return typeof value === 'number' ? hours(value) : '';
    case 'days':
      return typeof value === 'number' ? workingDaysText(value) : '';
    case 'number':
      return typeof value === 'number' ? String(value) : '';
    case 'boolean':
      return value ? 'yes' : 'no';
    case 'filled':
      return '';
    case 'signal':
      return (value as string[]).join(', ');
  }
}

/** "Status moved to is Building" reads badly; these read as phrases. */
function rowTokens(row: ConditionRow): RuleToken[] {
  const spec = FIELDS[row.field];
  const value = valueText(row);
  const valueKind = spec.kind === 'status' ? 'status' : 'value';
  const words = (text: string): RuleToken => ({ text, kind: 'word' });
  const tok = (text: string): RuleToken => ({ text, kind: valueKind });
  const negated = row.op === 'isNot';
  switch (row.field) {
    case 'change':
      if (!negated && (row.value as string[]).includes('any')) {
        return [tok('any change')];
      }
      return [
        words(negated ? 'the change is not' : 'the change is'),
        tok(value),
      ];
    case 'assignedTo':
      return [words(negated ? 'assigned, not to' : 'assigned to'), tok(value)];
    case 'statusFrom':
      return [words(negated ? 'moves, not from' : 'moves from'), tok(value)];
    case 'statusTo':
      return [words(negated ? 'moves, not to' : 'moves to'), tok(value)];
    case 'linkRelation':
      // "my issue is blocked by it": the link as the user's issue reads it.
      return negated
        ? [words('my issue isn’t linked as'), tok(value)]
        : [words('my issue'), tok(value), words('it')];
    case 'role': {
      // "I'm the assignee or reporter", "I'm not the watcher".
      const roles = (row.value as string[]).filter(isRole);
      return [
        words(negated ? "I'm not the" : "I'm the"),
        tok(roles.map((r) => ROLE_LABELS[r].toLowerCase()).join(' or ')),
      ];
    }
    case 'workingDay':
      return [
        words(row.value === !negated ? 'a working day' : 'not a working day'),
      ];
    case 'due':
      // "due within 2 working days", "overdue", "no due date".
      if (row.op === 'overdue') return [words('overdue')];
      if (row.op === 'isEmpty') return [words('no due date')];
      if (row.op === 'isNotEmpty') return [words('has a due date')];
      return [words('due within'), tok(value)];
  }
  if (spec.kind === 'filled') {
    return [
      words(
        `${spec.label.toLowerCase()} ${row.op === 'isEmpty' ? 'not filled' : 'filled'}`,
      ),
    ];
  }
  const label = words(`${spec.label.toLowerCase()} ${OP_LABELS[row.op]}`);
  return value ? [label, tok(value)] : [label];
}

export function actionTokens(action: Action): RuleToken[] {
  switch (action.do) {
    case 'needs_me':
      return [
        { text: 'Inbox', kind: 'needs' },
        ...(action.reason
          ? [{ text: `“${action.reason}”`, kind: 'word' } as RuleToken]
          : []),
      ];
    case 'hide':
      return [{ text: 'Hide', kind: 'hide' }];
    case 'clear':
      return [{ text: 'Clear from Inbox', kind: 'hide' }];
    case 'notify':
      return [{ text: 'Notify', kind: 'notify' }];
    case 'snooze':
      return [{ text: `Snooze ${hours(action.hours)}`, kind: 'flow' }];
    case 'mark_read':
      return [{ text: 'Mark read', kind: 'flow' }];
    case 'assistant':
      return [
        {
          text: `Ask the Assistant: ${action.recipeName || '…'}`,
          kind: 'agent',
        },
      ];
    case 'transition':
      return [{ text: `Move to ${action.to?.name ?? '…'}`, kind: 'jira' }];
    case 'comment':
      return [{ text: 'Comment', kind: 'jira' }];
    case 'set_field':
      return [{ text: `Set ${action.field || 'field'}`, kind: 'jira' }];
    case 'add_to_release':
      return [{ text: 'Add to release', kind: 'jira' }];
    case 'analyse':
      return [{ text: 'Analyse', kind: 'flow' }];
    case 'propose':
      return [{ text: `Propose: ${proposeText(action)}`, kind: 'jira' }];
  }
}

/**
 * A Propose action in words, as the rule says it: "Create issue in PAY",
 * "Move to Done", "Set Priority to High", "Comment on the linked issue".
 */
export function proposeText(action: ProposeAction): string {
  switch (action.kind) {
    case 'createIssue': {
      const where = [
        action.issueType,
        action.project && `in ${action.project}`,
        action.epic && `under ${action.epic}`,
      ].filter(Boolean);
      return where.length > 0
        ? `Create ${where.join(' ')}`
        : 'Create issue from its references';
    }
    case 'comment':
      return 'Comment on the linked issue';
    case 'link':
      return 'Link a suggested issue';
    case 'move':
      return `Move the linked issue to ${action.to?.name ?? '…'}`;
    case 'setField':
      return `Set ${action.field || 'field'}${action.value ? ` to ${action.value}` : ''}`;
  }
}

/** The list row's sentence: "When it is a Status change and changed by is not me → Inbox". */
export function ruleSentence(rule: Rule): RuleToken[] {
  const tokens: RuleToken[] = [];
  const word = (text: string) => tokens.push({ text, kind: 'word' });
  // A rule for specific issues leads with them ("PAY-12: When it moves to
  // …"); their Issue is rows aren't said again.
  const keys = ruleIssueKeys(rule);
  if (keys.length > 0) {
    tokens.push({ text: `${keys.join(', ')}:`, kind: 'value' });
    rule = {
      ...rule,
      if: {
        ...rule.if,
        conditions: rule.if.conditions.filter(
          (c) => isGroup(c) || c.field !== 'issue' || c.op !== 'is',
        ),
      },
    };
  }
  // Each kind opens its own way: "When …", "While …", "On a workday with
  // …", "Weekdays at 9:00, issues where …".
  const { when } = rule;
  if (when.kind === 'day') {
    const workday = rule.if.conditions.some(
      (c) =>
        !isGroup(c) &&
        c.field === 'workingDay' &&
        (c.value === true) === (c.op === 'is'),
    );
    if (workday && rule.if.match === 'all') {
      rule = {
        ...rule,
        if: {
          ...rule.if,
          conditions: rule.if.conditions.filter(
            (c) => isGroup(c) || c.field !== 'workingDay',
          ),
        },
      };
    }
    word(
      workday && rule.if.match === 'all'
        ? 'On a workday with'
        : 'On a day with',
    );
  } else if (when.kind === 'change') word('When');
  else if (when.kind === 'state') word('While');
  else if (when.kind === 'mail') word('When mail arrives where');
  else if (when.kind === 'message') word('When mail is read where');
  else if (rule.if.conditions.length === 0) word(slotText(when.days, when.at));
  else word(`${slotText(when.days, when.at)}, issues where`);

  const block = ({ match, conditions }: Conditions) => {
    const joiner = match === 'all' ? 'and' : 'or';
    conditions.forEach((condition, index) => {
      if (index > 0) word(joiner);
      if (isGroup(condition)) {
        word(condition.match === 'all' ? 'all of (' : 'any of (');
        condition.conditions.forEach((row, i) => {
          if (i > 0) word(condition.match === 'all' ? 'and' : 'or');
          tokens.push(...rowTokens(row));
        });
        word(')');
      } else {
        tokens.push(...rowTokens(condition));
      }
    });
  };
  if (isEventRule(rule)) {
    // "When the change is Comment on issues where assignee is me".
    block(rule.event);
    if (rule.event.conditions.length === 0) word('nothing yet');
    if (rule.if.conditions.length > 0) {
      word('on issues where');
      block(rule.if);
    }
  } else {
    block(rule.if);
    if (
      rule.if.conditions.length === 0 &&
      keys.length === 0 &&
      (rule.when.kind === 'state' ||
        rule.when.kind === 'mail' ||
        rule.when.kind === 'message')
    ) {
      word('nothing yet');
    }
  }
  word('→');
  for (const action of rule.then) tokens.push(...actionTokens(action));
  if (rule.then.length === 0) word('nothing');
  return tokens;
}

/** The editor's summary of one action's settings. */
export function actionSummary(action: Action): string {
  switch (action.do) {
    case 'needs_me':
      return action.reason ? `“${action.reason}”` : 'No reason';
    case 'hide':
      return 'Kept in the activity log';
    case 'clear':
      return 'Earlier changes leave Inbox';
    case 'notify':
      return action.title || 'Notification';
    case 'snooze':
      return `For ${hours(action.hours)}`;
    case 'mark_read':
      return 'The issue’s item';
    case 'assistant':
      if (!action.recipeId) return 'Pick a recipe';
      return action.scope
        ? `${action.recipeName} · ${scopeText(action.scope)}`
        : action.recipeName;
    case 'transition':
      return `${action.to?.name ?? 'Pick a status'} · asks first`;
    case 'comment':
      return `${action.text || 'No text'} · asks first`;
    case 'set_field':
      return `${action.field || 'Field'} = ${action.value} · asks first`;
    case 'add_to_release':
      return `${action.version === 'next_unreleased' ? 'Next unreleased' : action.version} · asks first`;
    case 'analyse':
      return 'Reads the message’s text';
    case 'propose':
      return `${proposeText(action)} · asks first`;
  }
}

export const ACTION_LABELS: Record<Action['do'], string> = {
  needs_me: 'Inbox',
  hide: 'Hide',
  clear: 'Clear from Inbox',
  notify: 'Notify',
  snooze: 'Snooze',
  mark_read: 'Mark read',
  assistant: 'Ask the Assistant',
  transition: 'Move to',
  comment: 'Comment',
  set_field: 'Set field',
  add_to_release: 'Add to release',
  analyse: 'Analyse',
  propose: 'Propose',
};

/** Every placeholder name any kind fills (model.ts › PLACEHOLDERS). */
export type PlaceholderName =
  | 'key'
  | 'title'
  | 'actor'
  | 'status.from'
  | 'status.to'
  | 'lastComment'
  | 'status'
  | 'day'
  | 'logged'
  | 'hours'
  | 'count'
  | 'keys'
  | 'from'
  | 'subject';

/**
 * Fills placeholders in action text ({key}, {status.to}, {count}, ...);
 * one the subject doesn't have reads as empty.
 */
export function fillPlaceholders(
  text: string,
  values: Partial<Record<PlaceholderName, string>>,
) {
  return text.replace(
    /\{(key|title|actor|status\.from|status\.to|lastComment|status|day|logged|hours|count|keys|from|subject)\}/g,
    (_, name: PlaceholderName) => values[name] ?? '',
  );
}

/**
 * The hours a day rule's Logged time compares with: its first Logged time
 * row's number, a working day's hours for `WORKDAY` (or with no such row).
 */
export function loggedThreshold(
  rule: Pick<Rule, 'when' | 'event' | 'if'>,
  dayHours: number,
) {
  const row = conditionRows(rule).find(
    (r) => r.field === 'loggedTime' && needsValue(r.op),
  );
  return typeof row?.value === 'number' ? row.value : dayHours;
}

/**
 * A day's placeholders (model.ts › PLACEHOLDERS): `{day}`, `{logged}` and
 * `{hours}`, the threshold the rule's Logged time row compares with ("8h").
 */
export const dayPlaceholders = (
  rule: Pick<Rule, 'when' | 'event' | 'if'>,
  day: string,
  loggedSeconds: number,
  dayHours: number,
): Partial<Record<PlaceholderName, string>> => ({
  day,
  logged: formatDuration(loggedSeconds),
  hours: formatDuration(loggedThreshold(rule, dayHours) * 3600),
});

/** A general run's scope in words: "My work", "The matched issues". */
export function scopeText(scope: WorkScope): string {
  switch (scope.kind) {
    case 'issues':
      return scope.keys.length > 0
        ? scope.keys.join(', ')
        : 'The matched issues';
    case 'epic':
      return `Epic ${scope.key}`;
    case 'myWork':
      return 'My work';
    case 'sprint':
      return scope.name ?? 'The sprint';
    case 'jql':
      return scope.jql ? `JQL: ${scope.jql}` : 'JQL';
  }
}

/**
 * An Ask the Assistant item whose recipe reads code and found no branch or
 * commit for the issue (the turn failed with `no-change`, nothing drafted).
 */
export function noChangeText(recipeName: string, issueKey?: string): string {
  return `Couldn’t draft ${recipeName || 'Draft'}${issueKey ? ` for ${issueKey}` : ''}: no change found`;
}

/**
 * What a Jira action asks the user to do, for its Inbox item; an Assistant
 * action's item: its draft ready to review.
 */
export function askText(action: Action): string {
  switch (action.do) {
    case 'assistant':
      return `${action.recipeName || 'Draft'} ready to review`;
    case 'transition':
      return `Move to ${action.to?.name ?? '…'}`;
    case 'comment':
      return `Comment “${action.text}”`;
    case 'set_field':
      return `Set ${action.field} to ${action.value}`;
    case 'add_to_release':
      return action.version === 'next_unreleased'
        ? 'Add to the next release'
        : `Add to ${action.version}`;
    default:
      return ACTION_LABELS[action.do];
  }
}

/**
 * A proposal's Inbox item (docs/plans/email.md › Proposals): "Create issue
 * “Rollout plan”", "Comment on PAY-12 from “Rollout”", "Link “Rollout” to
 * PAY-40", "Move PAY-12 to Done", "Set Labels of PAY-12 to api".
 */
export function proposalText(
  action: ProposeAction,
  proposal: {
    subject: string;
    title?: string;
    target?: { targetId: string };
  },
  key: string,
): string {
  switch (action.kind) {
    case 'createIssue':
      return `Create issue “${proposal.title ?? proposal.subject}”`;
    case 'comment':
      return `Comment on ${key} from “${proposal.subject}”`;
    case 'link':
      return `Link “${proposal.subject}” to ${proposal.target?.targetId ?? '…'}`;
    case 'move':
      return `Move ${key} to ${action.to?.name ?? '…'}`;
    case 'setField':
      return `Set ${action.field || 'field'} of ${key} to ${action.value ?? ''}`;
  }
}

/** Whether saving would move anything in Inbox: the question is asked only then. */
export const impactMoves = (impact: SaveImpact | undefined): boolean =>
  !!impact && impact.comesIn + impact.leaves > 0;

/**
 * The stored-changes question (docs/rules.md › Saving: stored changes):
 * "Also changes Inbox now: 3 come in, 1 leaves".
 */
export function saveImpactText(impact: SaveImpact): string {
  const parts = [
    impact.comesIn > 0
      ? `${impact.comesIn} come${impact.comesIn === 1 ? 's' : ''} in`
      : '',
    impact.leaves > 0
      ? `${impact.leaves} leave${impact.leaves === 1 ? 's' : ''}`
      : '',
  ].filter(Boolean);
  return `Also changes Inbox now: ${parts.join(', ')}`;
}

/** The question's tooltip: the issue keys that come in and leave. */
export function saveImpactKeys(impact: SaveImpact): string {
  return [
    impact.comesInKeys.length
      ? `Come in: ${impact.comesInKeys.join(', ')}`
      : '',
    impact.leavesKeys.length ? `Leave: ${impact.leavesKeys.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

const keysText = (keys: string[]) =>
  keys.length <= 1
    ? (keys[0] ?? '')
    : `${keys.slice(0, -1).join(', ')} and ${keys.at(-1)}`;

/**
 * A heads-up as one sentence (docs/rules.md › Heads-up), the same in the
 * editor, the Assistant's rule card and the rule tools.
 */
export function warningText(warning: RuleWarning): string {
  switch (warning.kind) {
    case 'duplicate':
      return `Same as “${warning.rule.name}”`;
    case 'covered':
      return warning.adds.length
        ? `“${warning.rule.name}” already does this; this only adds ${warning.adds.join(', ')}`
        : `“${warning.rule.name}” already does this`;
    case 'extends':
      return `“${warning.rule.name}” does the same for ${keysText(warning.theirs)}: add ${keysText(warning.issues)} there instead`;
    case 'blocked':
      return `“${warning.rule.name}” above hides these first (Stop other rules)`;
    case 'shadows':
      return `Stops “${warning.rule.name}” for these changes: they won’t reach Inbox`;
    case 'noEffect':
      return warning.above
        ? `Inbox wins: “${warning.rule.name}” still sends these to Inbox. Turn on Stop other rules and move this rule above it`
        : `Inbox wins: “${warning.rule.name}” still sends these to Inbox. Turn on Stop other rules`;
    case 'neverMatches':
      return `This can never match: ${warning.reason}`;
    case 'noisy':
      return `Would have sent ${warning.count} changes to Inbox in the last 30 days`;
    case 'unknownIssues':
      return warning.issues.length === 1
        ? `${warning.issues[0]} isn’t one of your issues: this won’t see its changes`
        : `${keysText(warning.issues)} aren’t your issues: this won’t see their changes`;
  }
}

/** `info` for what's worth knowing; `warning` for what likely isn't meant. */
export const warningTone = (warning: RuleWarning): 'warning' | 'info' =>
  warning.kind === 'noisy' ||
  warning.kind === 'extends' ||
  warning.kind === 'shadows'
    ? 'info'
    : 'warning';
