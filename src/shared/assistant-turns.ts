// Small decisions about the Assistant's turns, the same for main, a plugin
// and the renderer: what a new chat is called, what writes to a field, what
// reads code, what a turn is on, and a tool call in words.

import { isCaptureId, recordingLine, videoLine } from './captures';
import type {
  AssistantTurn,
  RepoChoice,
  TurnCall,
  TurnOrigin,
} from './assistant';
import {
  scopeLabel,
  type ConversationMessage,
  type ConversationScope,
  type WorkScope,
} from './conversations';
import type { FieldTarget } from './field-suggestions';
import { plural } from './format';
import type { DraftTarget, Skill } from './skills';
import type { RichTextField } from './rich-fields';

/** A title from the first words asked. */
export function titleFrom(text: string) {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 60 ? `${flat.slice(0, 60).trimEnd()}…` : flat;
}

/** A new chat's title from its scope (`scopeLabel`, cut). */
export function scopeTitle(
  scope: WorkScope | ConversationScope | undefined,
): string {
  return scope ? titleFrom(scopeLabel(scope)) : 'New conversation';
}

/** Whether a draft target writes to this field. */
export function writesTo(target: DraftTarget, field: FieldTarget) {
  return field === 'description'
    ? target.kind === 'description'
    : target.kind === 'field' && target.fieldId === field;
}

/** Where a field's text goes, on the issue's fields; null: no such field. */
export function fieldTarget(
  field: FieldTarget,
  fields: readonly RichTextField[],
): DraftTarget | null {
  if (field === 'description') return { kind: 'description' };
  const found = fields.find((f) => f.id === field);
  return found
    ? { kind: 'field', fieldId: found.id, fieldName: found.name }
    : null;
}

/** Whether a skill reads code (or only makes sense with it). */
export const skillReadsCode = (skill: Skill) =>
  skill.reads.includes('code') || skill.needsCode === true;

/** Whether a conversation's repositories were answered "without code". */
export const withoutCode = (repos: RepoChoice) =>
  Array.isArray(repos) && repos.length === 0;

/** The same asker: the user, or the same rule. */
export const sameOrigin = (a: TurnOrigin, b: TurnOrigin) =>
  a.kind === b.kind &&
  (a.kind === 'app' || (b.kind !== 'app' && a.ruleId === b.ruleId));

/**
 * Model calls a turn may make, the last one without tools: a skill reads
 * code for a while (Testing instructions, Description from code); a
 * question mostly needs a few reads, fewer still with no code to read.
 */
export function stepLimit(skill: boolean, code: boolean, browser = false) {
  if (browser) return BROWSER_STEPS;
  return skill ? 12 : code ? 8 : 5;
}

/**
 * A turn that acts on a browser page walks a flow (a booking: search, pick,
 * details, confirm, a picture), a tool call or two per step: room for it.
 */
export const BROWSER_STEPS = 30;

// ── A turn in progress ──────────────────────────────────────────────────

/** Steps a running turn lists: the newest few, the last one live. */
const STEPS_SHOWN = 4;

/**
 * The conversation's last turn when it was stopped before answering (no
 * message after it): what `Stopped · Continue` runs again; else null.
 */
export function stoppedTurn(
  turns: Record<string, AssistantTurn> | undefined,
  conversationId: string | undefined,
  messages: readonly ConversationMessage[],
): AssistantTurn | null {
  if (!conversationId) return null;
  const last = Object.values(turns ?? {})
    .filter((turn) => turn.conversationId === conversationId)
    .sort((a, b) => a.queuedAt - b.queuedAt)
    .at(-1);
  if (!last || last.state !== 'cancelled') return null;
  const lastAt = messages.at(-1)?.createdAt ?? 0;
  return (last.endedAt ?? last.queuedAt) < lastAt ? null : last;
}

/** What a turn is on, in words. */
function currentStep(
  running: boolean,
  steps: readonly string[],
  calls: readonly TurnCall[],
) {
  if (!running) return 'Waiting for the answer before it…';
  if (calls.length === 0) return steps.at(-1) ?? 'Starting…';
  // After the first tool call: running tools, or the model reading them.
  return calls.some((call) => call.output === undefined)
    ? 'Running tools…'
    : 'Reading the results…';
}

/**
 * Where a turn is: its earlier steps, oldest first (tool calls are their
 * own rows, not steps too), then the one it's on.
 */
export function turnSteps(turn: AssistantTurn): {
  running: boolean;
  earlier: string[];
  current: string;
} {
  const calls = turn.calls ?? [];
  const labels = new Set(calls.map((call) => call.label));
  const steps = turn.steps
    .filter((step) => !labels.has(step))
    .slice(-STEPS_SHOWN);
  const running = turn.state === 'running';
  return {
    running,
    earlier: running ? steps.slice(0, -1) : [],
    current: currentStep(running, steps, calls),
  };
}

// ── A tool call in words ────────────────────────────────────────────────

/** A tool call's output shows this many lines, then how many more. */
const OUTPUT_LINES = 40;
/** Rows a list shows, then `+N more`. */
const ROWS_SHOWN = 12;
/** A value cut to this in a field or a row. */
const VALUE_CHARS = 120;

/** A piece of a tool's result, readable (`TurnCallsPresenter` draws it). */
export type CallValue =
  /** Plain values: `total 3`, `from 2026-10-23`. */
  | { kind: 'fields'; fields: { name: string; value: string }[] }
  /** A list of things (issues, drafts, worklogs), a row each. */
  | {
      kind: 'rows';
      title: string;
      rows: { lead?: string; text: string; meta?: string }[];
      /** How many more than shown. */
      more: number;
    }
  /** An empty list: "No drafts". */
  | { kind: 'empty'; text: string }
  /** Text that isn't JSON (a file, a diff, an error): as code. */
  | { kind: 'text'; text: string }
  /**
   * A capture Relay kept (docs/plans/browser-bridge.md › Captures): a
   * screenshot, or a recording with its line (`34 requests · 2 failed`).
   */
  | { kind: 'capture'; id: string; recording?: string; video?: string };

/** The tool and its input, as the call's first code block. */
export function callInput(name: string, input: unknown) {
  const args = input === undefined ? '' : JSON.stringify(input, null, 2);
  return args && args !== '{}' ? `${name} ${args}` : name;
}

/** Output pretty when it's JSON, cut to its first lines. */
export function callOutput(output: string) {
  let text = output;
  try {
    text = JSON.stringify(JSON.parse(output), null, 2);
  } catch {
    // Text (a file, a diff, an error): as it came.
  }
  const lines = text.split('\n');
  return lines.length > OUTPUT_LINES
    ? `${lines.slice(0, OUTPUT_LINES).join('\n')}\n… ${plural(lines.length - OUTPUT_LINES, 'more line')}`
    : text;
}

/** A scalar as words: dates and times stay, booleans read yes/no. */
function scalar(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    const text = value.replace(/\s+/g, ' ').trim();
    return text.length > VALUE_CHARS ? `${text.slice(0, VALUE_CHARS)}…` : text;
  }
  // A small object with a name (a status, a person): its name.
  if (typeof value === 'object' && !Array.isArray(value)) {
    const named = value as Record<string, unknown>;
    for (const key of ['name', 'label', 'title', 'key']) {
      if (typeof named[key] === 'string') return scalar(named[key]);
    }
  }
  return null;
}

/** `startedAt` → `started at`, `totalSeconds` → `total seconds`. */
const words = (name: string) =>
  name
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();

/** The input as one line: `from 2026-10-23 · to 2026-10-24`. */
export function argsLine(input: unknown) {
  if (!input || typeof input !== 'object') return scalar(input) ?? '';
  return Object.entries(input as Record<string, unknown>)
    .flatMap(([name, value]) => {
      const text = Array.isArray(value)
        ? plural(value.length, 'item')
        : scalar(value);
      return text ? [`${words(name)} ${text}`] : [];
    })
    .join(' · ');
}

/** Fields whose value leads a row, then its text. */
const LEAD_FIELDS = ['key', 'issueKey', 'id', 'sha'];
const TEXT_FIELDS = [
  'summary',
  'title',
  'name',
  'subject',
  'label',
  'path',
  'message',
  'text',
  'body',
];

/** One thing in a list as a row: its key, its summary, a few other values. */
function rowOf(item: unknown) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return { text: scalar(item) ?? JSON.stringify(item) };
  }
  const record = item as Record<string, unknown>;
  const lead = LEAD_FIELDS.find((name) => typeof record[name] === 'string');
  const textName = TEXT_FIELDS.find((name) => scalar(record[name]));
  const meta = Object.entries(record)
    .filter(([name]) => name !== lead && name !== textName)
    .flatMap(([name, value]) => {
      const text = scalar(value);
      return text && text.length <= 40 ? [`${words(name)} ${text}`] : [];
    })
    .slice(0, 3)
    .join(' · ');
  return {
    ...(lead ? { lead: String(record[lead]) } : {}),
    text: textName ? (scalar(record[textName]) ?? '') : '',
    ...(meta ? { meta } : {}),
  };
}

/** A list as rows (or "No …"), titled by what it holds. */
function listOf(title: string, items: unknown[]): CallValue {
  if (items.length === 0) return { kind: 'empty', text: `No ${words(title)}` };
  return {
    kind: 'rows',
    title: words(title),
    rows: items.slice(0, ROWS_SHOWN).map(rowOf),
    more: Math.max(0, items.length - ROWS_SHOWN),
  };
}

/** What a tool returned, readable: its values, its lists, or its text. */
export function callResult(output: string): CallValue[] {
  let value: unknown;
  try {
    value = JSON.parse(output);
  } catch {
    return [{ kind: 'text', text: callOutput(output) }];
  }
  if (Array.isArray(value)) return [listOf('results', value)];
  if (!value || typeof value !== 'object') {
    return [{ kind: 'text', text: String(value) }];
  }
  const record = value as Record<string, unknown>;
  // A capture is its picture: its id, file and the words for the model
  // aren't the user's to read.
  const capture =
    typeof record.capture === 'string' && isCaptureId(record.capture)
      ? record.capture
      : null;
  const fields: { name: string; value: string }[] = [];
  const lists: CallValue[] = [];
  for (const [name, item] of Object.entries(record)) {
    if (capture && CAPTURE_KEYS.has(name)) continue;
    if (Array.isArray(item)) lists.push(listOf(name, item));
    else {
      const text = scalar(item);
      if (text) fields.push({ name: words(name), value: text });
    }
  }
  return [
    ...(capture
      ? [
          {
            kind: 'capture' as const,
            id: capture,
            ...(record.captureKind === 'recording'
              ? { recording: recordingOf(record) }
              : {}),
            ...(record.captureKind === 'video'
              ? { video: videoOf(record) }
              : {}),
          },
        ]
      : []),
    ...(fields.length ? [{ kind: 'fields' as const, fields }] : []),
    ...lists,
  ];
}

/** A recording's line from `browser_record_stop`'s result. */
function recordingOf(record: Record<string, unknown>) {
  const count = (value: unknown) => (typeof value === 'number' ? value : 0);
  const failed = Array.isArray(record.failed) ? record.failed.length : 0;
  const console = (record.console ?? {}) as { errors?: unknown };
  return recordingLine({
    requests: count(record.requests),
    failed: failed + count(record.moreFailed),
    errors: count(console.errors),
  });
}

/** A video's line from `browser_video_stop`'s result. */
function videoOf(record: Record<string, unknown>) {
  const count = (value: unknown) => (typeof value === 'number' ? value : 0);
  return videoLine({
    seconds: count(record.seconds),
    width: count(record.width),
    height: count(record.height),
    size: count(record.megabytes) * 1024 * 1024,
  });
}

/** A capture's own keys in a tool's result (`browser_screenshot`'s). */
const CAPTURE_KEYS = new Set([
  'capture',
  'captureKind',
  'path',
  'consolePath',
  'picture',
]);

/** A stored call in words, from its tool and the input's main value. */
export function callLabel(name: string, input: unknown) {
  const args = (input ?? {}) as Record<string, unknown>;
  const main = ['path', 'key', 'text', 'pattern', 'query', 'jql', 'rev'].find(
    (key) => typeof args[key] === 'string' && args[key],
  );
  const tool = name.replace(/_/g, ' ');
  return main ? `${tool} · ${String(args[main])}` : tool;
}
