// Rules as words: the list row's sentence, trigger labels, action summaries.
// Deterministic, built only from the model, so a rule reads the same in the
// list, the editor, ⌘K and exported files.

import { SHORT_DAY_NAMES } from '../calendar';
import type { ConversationScope } from '../conversations';
import { isRole, ROLE_LABELS } from '../involvement';
import type { RuleWarning, SaveImpact } from './check';
import {
  CATEGORY_LABELS,
  CHANGE_LABELS,
  FIELDS,
  OP_LABELS,
  isEventRule,
  isGroup,
  needsValue,
  ruleIssueKeys,
  type Action,
  type ChangeKind,
  type ConditionRow,
  type Conditions,
  type Rule,
  type RuleEnds,
  type StatusRef,
  type Trigger,
  type UserRef,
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

/** "on change", "after sync", "on demand", "weekdays 9:00". */
export function triggerLabel(trigger: Trigger) {
  switch (trigger.type) {
    case 'change':
      return 'on change';
    case 'sync':
      return 'after sync';
    case 'demand':
      return 'on demand';
    case 'schedule':
      return `${scheduleDays(trigger.days)} ${trigger.at.replace(/^0/, '')}`;
  }
}

/** All triggers, first letter capitalised: "On change, after sync". */
export function triggersText(rule: Pick<Rule, 'on'>) {
  const text = rule.on.map(triggerLabel).join(', ') || 'Never';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const userName = (user: UserRef) =>
  user.id === 'me' ? 'me' : (user as { name: string }).name;

const hours = (value: number) =>
  value >= 24 && value % 24 === 0
    ? `${value / 24} ${value === 24 ? 'day' : 'days'}`
    : `${value}h`;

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
      return typeof value === 'number' ? hours(value) : '';
    case 'number':
      return typeof value === 'number' ? String(value) : '';
    case 'boolean':
      return value ? 'yes' : 'no';
    case 'filled':
      return '';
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
    case 'run_rule':
      return [{ text: 'Run another rule', kind: 'flow' }];
    case 'stop':
      return [{ text: 'Stop', kind: 'flow' }];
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
  const schedule = rule.on.find((t) => t.type === 'schedule');
  if (rule.subject === 'day') word('On a day that is');
  else if (rule.on.some((t) => t.type === 'change')) word('When');
  else if (schedule)
    word(`${triggerLabel(schedule).replace(/^./, (c) => c.toUpperCase())}, if`);
  else word('If');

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
    if (rule.if.conditions.length === 0 && keys.length === 0) {
      word('nothing yet');
    }
  }
  word('→');
  for (const action of rule.then) tokens.push(...actionTokens(action));
  if (rule.then.length === 0) word('nothing');
  return tokens;
}

/** When a rule ends, as the editor's Ends row reads it. */
export function endsText(ends: RuleEnds | undefined): string {
  if (!ends) return 'Never';
  if ('on' in ends) return 'On a date';
  return ends.after === 'match'
    ? 'After its first match'
    : 'Once the issue is done';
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
    case 'run_rule':
      return action.rule ? 'Another rule' : 'Pick a rule';
    case 'stop':
      return 'Skip the rules below';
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
  }
}

export const ACTION_LABELS: Record<Action['do'], string> = {
  needs_me: 'Inbox',
  hide: 'Hide',
  clear: 'Clear from Inbox',
  notify: 'Notify',
  snooze: 'Snooze',
  mark_read: 'Mark read',
  run_rule: 'Run rule',
  stop: 'Stop',
  assistant: 'Ask the Assistant',
  transition: 'Move to',
  comment: 'Comment',
  set_field: 'Set field',
  add_to_release: 'Add to release',
};

/** Placeholders in action text: {key}, {title}, {actor}, {status.from}, {status.to}, {lastComment}. */
export function fillPlaceholders(
  text: string,
  values: Partial<
    Record<
      'key' | 'title' | 'actor' | 'status.from' | 'status.to' | 'lastComment',
      string
    >
  >,
) {
  return text.replace(
    /\{(key|title|actor|status\.from|status\.to|lastComment)\}/g,
    (_, name: keyof typeof values) => values[name] ?? '',
  );
}

/** A general run's scope in words: "My work", "The matched issues". */
export function scopeText(scope: ConversationScope): string {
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
