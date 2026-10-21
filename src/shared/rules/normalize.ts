// Coerces untrusted input (IPC params, stored JSON, imported files) into
// valid rules. Unknown fields, operators and actions are dropped, never
// guessed at.

import type { ConversationScope } from '../conversations';
import { isRole } from '../involvement';
import {
  DEFAULT_OPTIONS,
  FIELDS,
  isEventRule,
  isGroup,
  type Action,
  type Condition,
  type ConditionRow,
  type Conditions,
  type ConditionValue,
  type FieldKey,
  type Match,
  type Op,
  type Rule,
  type RuleEnds,
  type StatusRef,
  type Trigger,
  type UserRef,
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

function trigger(value: unknown): Trigger | null {
  if (!isObject(value)) return null;
  switch (value.type) {
    case 'change':
    case 'sync':
    case 'demand':
      return { type: value.type };
    case 'schedule': {
      const days = list(value.days, (d) =>
        typeof d === 'number' && d >= 0 && d <= 6 ? d : null,
      );
      const at = /^\d{2}:\d{2}$/.test(str(value.at)) ? str(value.at) : '09:00';
      return { type: 'schedule', days: [...new Set(days)].sort(), at };
    }
  }
  return null;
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

/** When a rule turns itself off; anything else is never. */
function ends(value: unknown): RuleEnds | undefined {
  if (!isObject(value)) return undefined;
  if (value.after === 'match' || value.after === 'done') {
    return { after: value.after };
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(str(value.on))
    ? { on: str(value.on) }
    : undefined;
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

const askFirst = (value: Loose) => bool(value.askFirst, true);

/** A general run's scope; anything else is no scope (each matched issue). */
function scope(value: unknown): ConversationScope | undefined {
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

function action(value: unknown): Action | null {
  if (!isObject(value)) return null;
  switch (value.do) {
    case 'needs_me':
      return { do: 'needs_me', reason: str(value.reason) };
    case 'hide':
    case 'clear':
    case 'mark_read':
    case 'stop':
      return { do: value.do };
    case 'notify': {
      const body = str(value.body);
      return {
        do: 'notify',
        title: str(value.title),
        ...(body ? { body } : {}),
      };
    }
    case 'snooze':
      return { do: 'snooze', hours: num(value.hours) ?? 24 };
    case 'run_rule':
      return { do: 'run_rule', rule: str(value.rule) };
    case 'assistant': {
      const where = scope(value.scope);
      return {
        do: 'assistant',
        recipeId: str(value.recipeId),
        recipeName: str(value.recipeName),
        ...(where ? { scope: where } : {}),
      };
    }
    // "Ask the agent" (a free prompt, never run) became Ask the Assistant;
    // its prompt names no recipe, so one is left to pick.
    case 'agent':
      return { do: 'assistant', recipeId: '', recipeName: '' };
    case 'transition':
      return {
        do: 'transition',
        to: status(value.to),
        askFirst: askFirst(value),
      };
    case 'comment':
      return {
        do: 'comment',
        text: str(value.text),
        askFirst: askFirst(value),
      };
    case 'set_field':
      return {
        do: 'set_field',
        field: str(value.field),
        value: str(value.value),
        askFirst: askFirst(value),
      };
    case 'add_to_release':
      return {
        do: 'add_to_release',
        version: str(value.version, 'next_unreleased'),
        askFirst: askFirst(value),
      };
  }
  return null;
}

/** A valid rule from anything, or null when it has no id. */
export function normalizeRule(value: unknown): Rule | null {
  if (!isObject(value)) return null;
  const id = str(value.id).trim();
  if (!id) return null;
  const subject = value.subject === 'day' ? 'day' : 'issue';
  const on = list(value.on, trigger);
  const blocks =
    !isObject(value.event) && isEventRule({ subject, on })
      ? splitBlocks(conditions(value.if))
      : { event: conditions(value.event), if: conditions(value.if) };
  const options = isObject(value.options) ? value.options : {};
  const builtIn = str(value.builtIn) || undefined;
  const problem = str(value.problem) || undefined;
  const until = ends(value.ends);
  const endedAt = num(value.endedAt);
  return {
    id,
    name: str(value.name, 'Untitled rule'),
    enabled: bool(value.enabled, true),
    ...(builtIn ? { builtIn } : {}),
    subject,
    on,
    event: blocks.event,
    if: blocks.if,
    then: list(value.then, action),
    // Only known options are read: `applyToExisting`, now asked at Save
    // (docs/rules.md › Saving: stored changes), is dropped.
    options: {
      askBeforeJira: bool(options.askBeforeJira, DEFAULT_OPTIONS.askBeforeJira),
      stopOnMatch: bool(options.stopOnMatch, DEFAULT_OPTIONS.stopOnMatch),
    },
    ...(problem ? { problem } : {}),
    ...(until ? { ends: until } : {}),
    ...(endedAt !== null ? { endedAt } : {}),
  };
}

/** The file Export writes and Import reads. */
export interface RulesFile {
  /** `jira-assistant` in files exported before the app was Relay. */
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
