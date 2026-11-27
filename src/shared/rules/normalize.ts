// Coerces untrusted input (IPC params, stored JSON, imported files, the
// editor's drafts, MCP and the Assistant) into valid, coherent rules: one
// step for all of them. Unknown fields, operators and actions are dropped,
// never guessed at; what the rule's When doesn't allow is stripped
// (docs/rules.md › Model).

import type { WorkScope } from '../conversations';
import { isRole } from '../involvement';
import {
  allowsAction,
  FIELDS,
  fitsBlock,
  isGroup,
  NOTIFY_TITLES,
  type Action,
  type Condition,
  type ConditionBlock,
  type ConditionRow,
  type Conditions,
  type ConditionValue,
  type FieldKey,
  type Match,
  type Op,
  type Rule,
  type RuleWhen,
  type StatusRef,
  type UserRef,
  type WhenKind,
  WORKDAY,
} from './model';

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value : fallback;
const num = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const bool = (value: unknown, fallback: boolean) =>
  typeof value === 'boolean' ? value : fallback;
const match = (value: unknown): Match => (value === 'any' ? 'any' : 'all');

function status(value: unknown): StatusRef | null {
  if (!isObject(value)) return null;
  const id = str(value.id);
  const name = str(value.name);
  if (!id && !name) return null;
  const projectKey = str(value.projectKey) || undefined;
  return { id, name, ...(projectKey ? { projectKey } : {}) };
}

function user(value: unknown): UserRef | null {
  if (!isObject(value)) return null;
  const id = str(value.id);
  if (id === 'me') return { id: 'me' };
  return id ? { id, name: str(value.name, id) } : null;
}

const list = <T>(value: unknown, item: (v: unknown) => T | null): T[] =>
  Array.isArray(value) ? value.map(item).filter((v): v is T => v !== null) : [];

const slot = (value: Loose) => {
  const days = list(value.days, (d) =>
    typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6 ? d : null,
  );
  const at = /^([01]\d|2[0-3]):[0-5]\d$/.test(str(value.at))
    ? str(value.at)
    : '09:00';
  return { days: [...new Set(days)].sort(), at };
};

/** The problem a rule with no When is turned off with. */
export const NO_WHEN = 'Had no trigger; pick When';

/**
 * Conditions the app no longer has: Bounced back, Possible regression,
 * Waiting on someone quiet, Last blocker done, Waiting on another team.
 */
const RETIRED_FIELDS = new Set([
  'bounceBack',
  'possibleRegression',
  'waitingQuietDays',
  'blockerDone',
  'waitingOnTeam',
  // Git evidence, gone with product knowledge (Nov 19).
  'releaseAtRisk',
  'mergedNotMoved',
  'doneNotMerged',
]);

/**
 * Turned off, with why: its rows lose a condition the app no longer has,
 * and the rule without it would match more than it did.
 */
export const RETIRED_CONDITION =
  'One of its conditions was removed from the app; check the rule before turning it on';

/** Whether a stored rule names a retired condition, in any block or group. */
function usesRetired(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(usesRetired);
  if (!isObject(value)) return false;
  if (typeof value.field === 'string' && RETIRED_FIELDS.has(value.field))
    return true;
  return usesRetired(value.conditions);
}

/**
 * The rule's When: `when` as stored, else read from the triggers older
 * rules kept (`subject` and `on`). Issue + On change (whatever else) is a
 * change rule; issue + after sync or on demand, a state rule; issue + a
 * schedule only, a summary; a day rule stays one. No trigger at all keeps
 * the subject's kind and reports `NO_WHEN`.
 */
function readWhen(value: Loose): { when: RuleWhen; missing?: boolean } {
  if (isObject(value.when)) {
    switch (value.when.kind) {
      case 'change':
      case 'state':
      case 'day':
        return { when: { kind: value.when.kind } };
      case 'summary':
        return { when: { kind: 'summary', ...slot(value.when) } };
    }
  }
  const day = value.subject === 'day';
  const triggers = Array.isArray(value.on) ? value.on.filter(isObject) : [];
  const types = new Set(triggers.map((t) => t.type));
  if (day) return { when: { kind: 'day' }, missing: types.size === 0 };
  if (types.has('change')) return { when: { kind: 'change' } };
  if (types.has('sync') || types.has('demand')) {
    return { when: { kind: 'state' } };
  }
  const schedule = triggers.find((t) => t.type === 'schedule');
  if (schedule) return { when: { kind: 'summary', ...slot(schedule) } };
  // A `when` we can't read, or no trigger: a change rule if it has What
  // happened rows, else a state rule; off until When is picked.
  const events =
    isObject(value.event) &&
    Array.isArray(value.event.conditions) &&
    value.event.conditions.length > 0;
  return {
    when: { kind: events ? 'change' : 'state' },
    missing: true,
  };
}

function conditionValue(field: FieldKey, value: unknown): ConditionValue {
  switch (FIELDS[field].kind) {
    case 'status':
      return list(value, status);
    case 'user':
      return list(value, user);
    case 'change':
    case 'category':
    case 'text':
      return list(value, (v) => (typeof v === 'string' && v ? v : null));
    case 'role':
      return [...new Set(list(value, (v) => (isRole(v) ? v : null)))];
    case 'duration':
      // Logged time may be a working day's length instead of hours.
      return field === 'loggedTime' && value === WORKDAY ? WORKDAY : num(value);
    case 'days':
    case 'number':
      return num(value);
    case 'boolean':
      return bool(value, true);
    case 'filled':
      return null;
  }
}

function row(value: unknown): ConditionRow | null {
  if (!isObject(value)) return null;
  // "I'm watching" (yes / no) became My role: Watcher.
  if (value.field === 'watching') {
    const watching = (value.op === 'isNot') === (value.value === false);
    return {
      field: 'role',
      op: watching ? 'is' : 'isNot',
      value: ['watcher'],
    };
  }
  // "No update for" counted hours; it counts working days now (72h → 3).
  if (value.field === 'noUpdateFor') {
    const hours = num(value.value);
    return row({
      ...value,
      field: 'noUpdateDays',
      value: hours === null ? null : Math.ceil(hours / 24),
    });
  }
  const field = value.field as FieldKey;
  if (!Object.hasOwn(FIELDS, field)) return null;
  const ops = FIELDS[field].ops;
  const op = ops.includes(value.op as Op) ? (value.op as Op) : ops[0];
  const read = conditionValue(field, value.value);
  // Issue keys as Jira writes them, once each.
  return {
    field,
    op,
    value:
      field === 'issue'
        ? [...new Set((read as string[]).map((k) => k.trim().toUpperCase()))]
        : read,
  };
}

function condition(value: unknown): Condition | null {
  if (isObject(value) && Array.isArray(value.conditions)) {
    return {
      match: match(value.match),
      conditions: list(value.conditions, row),
    };
  }
  return row(value);
}

function conditions(value: unknown): Conditions {
  const block = isObject(value) ? value : {};
  return {
    match: match(block.match),
    conditions: list(block.conditions, condition),
  };
}

const isEventCondition = (c: Condition) =>
  isGroup(c)
    ? c.conditions.length > 0 &&
      c.conditions.every((r) => FIELDS[r.field].scope === 'event')
    : FIELDS[c.field].scope === 'event';

/**
 * Rules saved before What happened existed keep one `if` list mixing both
 * scopes: event rows (and all-event groups) move to What happened, each
 * block keeping the old All / Any. A rule left with no event rows matched
 * every change, so it gets "The change is Any change" and now says so.
 */
function splitBlocks(old: Conditions): { event: Conditions; if: Conditions } {
  const events = old.conditions.filter(isEventCondition);
  return {
    event: {
      match: events.length > 0 ? old.match : 'all',
      conditions:
        events.length > 0
          ? events
          : [{ field: 'change', op: 'is', value: ['any'] }],
    },
    if: {
      match: old.match,
      conditions: old.conditions.filter((c) => !isEventCondition(c)),
    },
  };
}

/** A general run's scope; anything else is no scope (each matched issue). */
function scope(value: unknown): WorkScope | undefined {
  if (!isObject(value)) return undefined;
  switch (value.kind) {
    case 'issues':
      return {
        kind: 'issues',
        keys: list(value.keys, (k) => (typeof k === 'string' && k ? k : null)),
      };
    case 'epic':
      return str(value.key) ? { kind: 'epic', key: str(value.key) } : undefined;
    case 'myWork':
      return { kind: 'myWork' };
    case 'sprint': {
      const name = str(value.name);
      return name ? { kind: 'sprint', name } : { kind: 'sprint' };
    }
    case 'jql':
      return { kind: 'jql', jql: str(value.jql) };
  }
  return undefined;
}

/**
 * Action text: `{workday}` (a working day's length) became `{hours}`, the
 * hours the rule's Logged time row compares with.
 */
const text = (value: unknown) => str(value).replaceAll('{workday}', '{hours}');

function action(value: unknown): Action | null {
  if (!isObject(value)) return null;
  switch (value.do) {
    case 'needs_me':
      return { do: 'needs_me', reason: text(value.reason) };
    case 'hide':
    case 'clear':
    case 'mark_read':
      return { do: value.do };
    case 'notify': {
      const body = text(value.body);
      return {
        do: 'notify',
        title: text(value.title),
        ...(body ? { body } : {}),
      };
    }
    case 'snooze':
      return { do: 'snooze', hours: num(value.hours) ?? 24 };
    case 'standup':
      return { do: 'standup' };
    case 'assistant': {
      const where = scope(value.scope);
      return {
        do: 'assistant',
        // Skills were recipes: a rule saved before names `recipeId`.
        skillId: str(value.skillId ?? value.recipeId),
        skillName: str(value.skillName ?? value.recipeName),
        ...(where ? { scope: where } : {}),
      };
    }
    // "Ask the agent" (a free prompt, never run) became Ask the Assistant;
    // its prompt names no skill, so one is left to pick.
    case 'agent':
      return { do: 'assistant', skillId: '', skillName: '' };
    case 'transition':
      return { do: 'transition', to: status(value.to) };
    case 'comment':
      return { do: 'comment', text: str(value.text) };
    case 'set_field':
      return {
        do: 'set_field',
        field: str(value.field),
        value: str(value.value),
      };
    case 'add_to_release':
      return {
        do: 'add_to_release',
        version: str(value.version, 'next_unreleased'),
      };
    case 'playbook':
      return {
        do: 'playbook',
        playbookId: str(value.playbookId),
        playbookName: str(value.playbookName),
      };
  }
  return null;
}

/** A block keeping only the rows its kind offers; emptied groups go. */
function fitBlock(
  kind: WhenKind,
  block: ConditionBlock,
  value: Conditions,
): Conditions {
  const fits = (row: ConditionRow) => fitsBlock(kind, block, row.field);
  return {
    match: value.match,
    conditions: value.conditions.flatMap((c): Condition[] => {
      if (!isGroup(c)) return fits(c) ? [c] : [];
      const rows = c.conditions.filter(fits);
      return rows.length > 0 ? [{ ...c, conditions: rows }] : [];
    }),
  };
}

const NONE: Conditions = { match: 'all', conditions: [] };

/**
 * The rule as its When allows (docs/rules.md › Model): What happened only on
 * change rules, each block only its kind's fields, only the kind's actions
 * (Hide and Clear on change rules, no Jira or Mark read on day rules, ...),
 * Stop other rules only on change rules. Used on every rule read, and when
 * the editor switches kind.
 */
export function coherentRule(rule: Rule): Rule {
  const kind = rule.when.kind;
  const change = kind === 'change';
  return {
    ...rule,
    event: change ? fitBlock(kind, 'event', rule.event) : NONE,
    if: fitBlock(kind, 'if', rule.if),
    then: rule.then
      .filter((a) => allowsAction(kind, a.do))
      // An issue's title says nothing on a day or a summary ("2026-10-20
      // 2026-10-20"): the kind's own default instead.
      .map((a) =>
        a.do === 'notify' &&
        (kind === 'day' || kind === 'summary') &&
        a.title === NOTIFY_TITLES.change
          ? { ...a, title: NOTIFY_TITLES[kind] }
          : a,
      ),
    options: { stopOnMatch: change && rule.options.stopOnMatch },
  };
}

/** The Standup notes skill (`RETIRED_SKILLS`), retired for the built-in standup (docs/plans/standup.md). */
export const STANDUP_SKILL = 'standup-notes';

/**
 * A summary rule that asked the Assistant for Standup notes puts the
 * built-in standup in Inbox instead, once. Other kinds can't: theirs keep
 * the skill's name, as for any skill that's gone.
 */
function retiredSkills(kind: WhenKind, then: Action[]): Action[] {
  if (kind !== 'summary') return then;
  const out: Action[] = [];
  for (const a of then) {
    const next: Action =
      a.do === 'assistant' && a.skillId === STANDUP_SKILL
        ? { do: 'standup' }
        : a;
    if (next.do === 'standup' && out.some((o) => o.do === 'standup')) continue;
    out.push(next);
  }
  return out;
}

/** A valid, coherent rule from anything, or null when it has no id. */
export function normalizeRule(value: unknown): Rule | null {
  if (!isObject(value)) return null;
  const id = str(value.id).trim();
  if (!id) return null;
  const { when, missing } = readWhen(value);
  const change = when.kind === 'change';
  const blocks =
    !isObject(value.event) && change
      ? splitBlocks(conditions(value.if))
      : { event: conditions(value.event), if: conditions(value.if) };
  const options = isObject(value.options) ? value.options : {};
  const builtIn = str(value.builtIn) || undefined;
  const retired =
    !str(value.builtIn) &&
    (usesRetired(isObject(value.event) ? value.event.conditions : null) ||
      usesRetired(isObject(value.if) ? value.if.conditions : null));
  const problem = missing
    ? NO_WHEN
    : retired
      ? RETIRED_CONDITION
      : str(value.problem) || undefined;
  const raw = Array.isArray(value.then) ? value.then : [];
  // A Stop action (older rules) is the Stop other rules option.
  const stops = raw.some((a) => isObject(a) && a.do === 'stop');
  return coherentRule({
    id,
    name: str(value.name, 'Untitled rule'),
    enabled: missing || retired ? false : bool(value.enabled, true),
    ...(builtIn ? { builtIn } : {}),
    when,
    event: blocks.event,
    if: blocks.if,
    then: retiredSkills(when.kind, list(raw, action)),
    // Only known options are read.
    options: {
      stopOnMatch: bool(options.stopOnMatch, false) || stops,
    },
    ...(problem ? { problem } : {}),
  });
}

/** The file Export writes and Import reads. */
export interface RulesFile {
  app: 'relay';
  kind: 'rules';
  version: 1;
  exportedAt: string;
  rules: Rule[];
}

export function toRulesFile(rules: Rule[], now = new Date()): RulesFile {
  return {
    app: 'relay',
    kind: 'rules',
    version: 1,
    exportedAt: now.toISOString(),
    rules,
  };
}

/** The rules in an imported file; throws with a readable reason when it isn't one. */
export function parseRulesFile(text: string): Rule[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const rules = Array.isArray(parsed)
    ? parsed
    : isObject(parsed) && Array.isArray(parsed.rules)
      ? parsed.rules
      : null;
  if (!rules) throw new Error('The file has no rules in it.');
  return list(rules, normalizeRule);
}

/** One rule from a request's args; a new rule (no id yet) gets a stand-in. */
const argRule = (value: unknown) =>
  isObject(value) ? normalizeRule({ id: 'new', ...value }) : null;

/**
 * The rules an MCP request would save or import, read from its args
 * (`rule`, `rules`, or a rules `file`, also under `params`), so the approver
 * sees each one's sentence. Anything that isn't a rule is skipped.
 */
export function requestRules(args: unknown): Rule[] {
  if (!isObject(args)) return [];
  const found: Rule[] = [];
  const read = (from: Loose) => {
    const one = argRule(from.rule);
    if (one) found.push(one);
    if (Array.isArray(from.rules)) {
      for (const value of from.rules) {
        const rule = argRule(value);
        if (rule) found.push(rule);
      }
    }
    if (from.file !== undefined) {
      try {
        found.push(
          ...parseRulesFile(
            typeof from.file === 'string'
              ? from.file
              : JSON.stringify(from.file),
          ),
        );
      } catch {
        // Not a rules file: the raw args still show below.
      }
    }
  };
  read(args);
  if (isObject(args.params)) read(args.params);
  return found;
}
