// Coerces untrusted input (IPC params, stored JSON, imported files) into
// valid rules. Unknown fields, operators and actions are dropped, never
// guessed at.

import {
  DEFAULT_OPTIONS,
  FIELDS,
  type Action,
  type Condition,
  type ConditionRow,
  type ConditionValue,
  type FieldKey,
  type Match,
  type Op,
  type Rule,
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
  const field = value.field as FieldKey;
  if (!Object.hasOwn(FIELDS, field)) return null;
  const ops = FIELDS[field].ops;
  const op = ops.includes(value.op as Op) ? (value.op as Op) : ops[0];
  return { field, op, value: conditionValue(field, value.value) };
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

const askFirst = (value: Loose) => bool(value.askFirst, true);

function action(value: unknown): Action | null {
  if (!isObject(value)) return null;
  switch (value.do) {
    case 'needs_me':
      return { do: 'needs_me', reason: str(value.reason) };
    case 'hide':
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
    case 'agent':
      return {
        do: 'agent',
        prompt: str(value.prompt),
        output:
          value.output === 'draft_comment' ? 'draft_comment' : 'suggestion',
      };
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
  const when = isObject(value.if) ? value.if : {};
  const options = isObject(value.options) ? value.options : {};
  const builtIn = str(value.builtIn) || undefined;
  const problem = str(value.problem) || undefined;
  return {
    id,
    name: str(value.name, 'Untitled rule'),
    enabled: bool(value.enabled, true),
    ...(builtIn ? { builtIn } : {}),
    subject: value.subject === 'day' ? 'day' : 'issue',
    on: list(value.on, trigger),
    if: {
      match: match(when.match),
      conditions: list(when.conditions, condition),
    },
    then: list(value.then, action),
    options: {
      askBeforeJira: bool(options.askBeforeJira, DEFAULT_OPTIONS.askBeforeJira),
      oncePerIssuePerEvent: bool(
        options.oncePerIssuePerEvent,
        DEFAULT_OPTIONS.oncePerIssuePerEvent,
      ),
      stopOnMatch: bool(options.stopOnMatch, DEFAULT_OPTIONS.stopOnMatch),
    },
    ...(problem ? { problem } : {}),
  };
}

/** The file Export writes and Import reads. */
export interface RulesFile {
  app: 'jira-assistant';
  kind: 'rules';
  version: 1;
  exportedAt: string;
  rules: Rule[];
}

export function toRulesFile(rules: Rule[], now = new Date()): RulesFile {
  return {
    app: 'jira-assistant',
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
