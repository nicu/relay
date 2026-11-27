// Untrusted input (an MCP client's JSON, a model's answer, a stored row)
// coerced into change-set operations. Takes both the typed shape
// (`issueKey`, `body`, `evidence: { quote }`) and the flat one a small
// model is asked for (`issue`, `text`, `quote`): see skill.ts. What can't
// be read as an operation is rejected with why; nothing here decides
// whether an operation is allowed (check.ts does).

import {
  CHANGE_FIELDS,
  CHANGE_OP_KINDS,
  type ChangeField,
  type ChangeOp,
  type ChangeOpKind,
  type ChangeValue,
  type Evidence,
  type RejectedOp,
} from './model';

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A trimmed string, cut at `max`; empty or not a string: undefined. */
const text = (value: unknown, max: number): string | undefined => {
  if (typeof value === 'number' && Number.isFinite(value))
    value = String(value);
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
};

const upperKey = (value: unknown) => text(value, 40)?.toUpperCase();

/** Most operations one set may hold. */
export const MAX_OPS = 50;
export const SUMMARY_MAX = 255;
export const BODY_MAX = 32_000;
const QUOTE_MAX = 1_000;
const WHY_MAX = 300;

const KIND_ALIASES: Record<string, ChangeOpKind> = {
  createissue: 'createIssue',
  create: 'createIssue',
  issue: 'createIssue',
  ticket: 'createIssue',
  draft: 'createIssue',
  comment: 'comment',
  setfield: 'setField',
  field: 'setField',
  set: 'setField',
  link: 'link',
  adddecision: 'addDecision',
  decision: 'addDecision',
  'decision.add': 'addDecision',
  attachcapture: 'attachCapture',
  attach: 'attachCapture',
  capture: 'attachCapture',
};

const FIELD_ALIASES: Record<string, ChangeField> = {
  status: 'status',
  fixversion: 'fixVersions',
  fixversions: 'fixVersions',
  version: 'fixVersions',
  release: 'fixVersions',
  duedate: 'duedate',
  due: 'duedate',
  startdate: 'startDate',
  start: 'startDate',
  labels: 'labels',
  label: 'labels',
  priority: 'priority',
  points: 'points',
  storypoints: 'points',
  estimate: 'points',
  epic: 'epic',
  summary: 'summary',
  title: 'summary',
};

const squash = (value: string) => value.toLowerCase().replace(/[\s_-]+/g, '');

export function opKind(value: unknown): ChangeOpKind | undefined {
  if (typeof value !== 'string') return undefined;
  if ((CHANGE_OP_KINDS as readonly string[]).includes(value)) {
    return value as ChangeOpKind;
  }
  return KIND_ALIASES[squash(value)];
}

export function changeField(value: unknown): ChangeField | undefined {
  if (typeof value !== 'string') return undefined;
  if ((CHANGE_FIELDS as readonly string[]).includes(value)) {
    return value as ChangeField;
  }
  return FIELD_ALIASES[squash(value)];
}

function changeValue(value: unknown): ChangeValue | undefined {
  if (value === null) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') return value.trim().slice(0, BODY_MAX);
  if (Array.isArray(value)) {
    const items = value.flatMap((item) => text(item, 255) ?? []);
    return items.slice(0, 50);
  }
  return undefined;
}

/**
 * Where `quote` is in `source`: exactly, else ignoring case and runs of
 * white space. None: it isn't there (the proposer paraphrased or made it up).
 */
export function locateQuote(
  source: string,
  quote: string,
): { start: number; end: number } | null {
  if (!quote) return null;
  const exact = source.indexOf(quote);
  if (exact >= 0) return { start: exact, end: exact + quote.length };
  // The source with white space squashed, and where each kept character was.
  const kept: number[] = [];
  let flat = '';
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      if (flat.endsWith(' ') || flat === '') continue;
      flat += ' ';
    } else flat += ch.toLowerCase();
    kept.push(i);
  }
  const wanted = quote.toLowerCase().replace(/\s+/g, ' ').trim();
  const at = flat.indexOf(wanted);
  if (at < 0 || !wanted) return null;
  return { start: kept[at], end: kept[at + wanted.length - 1] + 1 };
}

function evidenceOf(
  raw: Loose,
  source: string | undefined,
): Evidence | undefined {
  const given = isObject(raw.evidence) ? raw.evidence.quote : raw.evidence;
  const quote = text(given ?? raw.quote, QUOTE_MAX);
  if (!quote) return undefined;
  const span = source ? locateQuote(source, quote) : null;
  return span ? { quote, ...span } : { quote };
}

/** An operation without its id, evidence and why (each kind kept apart). */
type OpBody = ChangeOp extends infer O
  ? O extends ChangeOp
    ? Omit<O, 'id' | 'evidence' | 'why'>
    : never
  : never;

/** The operation's own parts, or why it isn't one. */
function opBody(raw: Loose, kind: ChangeOpKind): OpBody | string {
  const issueKey = upperKey(raw.issueKey ?? raw.issue ?? raw.key);
  switch (kind) {
    case 'createIssue': {
      const projectKey = upperKey(raw.projectKey ?? raw.project);
      const summary = text(raw.summary ?? raw.title, SUMMARY_MAX);
      if (!summary) return 'A new issue needs a title.';
      if (!projectKey) return 'A new issue needs a project.';
      const description = text(raw.description ?? raw.text, BODY_MAX);
      const epicKey = upperKey(raw.epicKey ?? raw.epic);
      return {
        kind,
        projectKey,
        type: text(raw.type ?? raw.issueType, 60) ?? 'Task',
        summary,
        ...(description ? { description } : {}),
        ...(epicKey ? { epicKey } : {}),
      };
    }
    case 'comment': {
      const body = text(raw.body ?? raw.text, BODY_MAX);
      if (!issueKey) return 'A comment needs an issue.';
      if (!body) return 'A comment needs words.';
      return { kind, issueKey, body };
    }
    case 'setField': {
      const field = changeField(raw.field);
      if (!issueKey) return 'A field change needs an issue.';
      if (!field) {
        return `Unknown field ${JSON.stringify(raw.field ?? '')}: it takes ${CHANGE_FIELDS.join(', ')}.`;
      }
      const value = changeValue(raw.value ?? raw.text ?? null);
      if (value === undefined) return `No value for ${field}.`;
      return { kind, issueKey, field, value };
    }
    case 'link': {
      const otherKey = upperKey(raw.otherKey ?? raw.other ?? raw.to);
      if (!issueKey || !otherKey) return 'A link needs two issues.';
      return {
        kind,
        issueKey,
        otherKey,
        type:
          text(raw.type ?? raw.linkType ?? raw.link ?? raw.value, 60) ??
          'Relates',
      };
    }
    case 'attachCapture': {
      const captureId = text(raw.captureId ?? raw.capture, 60);
      if (!issueKey) return 'A capture goes on an issue.';
      if (!captureId) return 'A capture is named by its id.';
      const label = text(raw.label ?? raw.summary ?? raw.text, 120);
      return { kind, issueKey, captureId, ...(label ? { label } : {}) };
    }
    case 'addDecision': {
      const body = text(raw.text ?? raw.body ?? raw.summary, BODY_MAX);
      const epicKey = upperKey(raw.epicKey ?? raw.epic);
      const commentId = text(raw.commentId ?? raw.comment, 40);
      if (!body) return 'A decision needs words.';
      if (!issueKey && !epicKey)
        return 'A decision needs the issue it was made on, or its epic.';
      return {
        kind,
        ...(issueKey ? { issueKey } : {}),
        ...(epicKey ? { epicKey } : {}),
        ...(commentId ? { commentId } : {}),
        text: body,
      };
    }
  }
}

/**
 * Operations from untrusted input, each with a fresh id (`op-1`…) and its
 * evidence located in `source`; the rest rejected with why. At most
 * `MAX_OPS` are kept.
 */
export function normalizeOps(
  value: unknown,
  source?: string,
): { ops: ChangeOp[]; rejected: RejectedOp[] } {
  const list = Array.isArray(value)
    ? value
    : isObject(value) && Array.isArray(value.ops)
      ? value.ops
      : null;
  if (!list) {
    return {
      ops: [],
      rejected: [{ op: value, reason: 'Not a list of operations.' }],
    };
  }
  const ops: ChangeOp[] = [];
  const rejected: RejectedOp[] = [];
  for (const raw of list) {
    if (!isObject(raw)) {
      rejected.push({ op: raw, reason: 'Not an operation.' });
      continue;
    }
    const kind = opKind(raw.kind ?? raw.op ?? raw.type);
    // A flat answer's `kind` "none" (nothing to do) is no operation at all.
    if (!kind) {
      if (squash(String(raw.kind ?? '')) !== 'none') {
        rejected.push({
          op: raw,
          reason: `Unknown kind ${JSON.stringify(raw.kind ?? '')}.`,
        });
      }
      continue;
    }
    if (ops.length >= MAX_OPS) {
      rejected.push({ op: raw, reason: `More than ${MAX_OPS} operations.` });
      continue;
    }
    const body = opBody(raw, kind);
    if (typeof body === 'string') {
      rejected.push({ op: raw, reason: body });
      continue;
    }
    const evidence = evidenceOf(raw, source);
    const why = text(raw.why ?? raw.reason, WHY_MAX);
    ops.push({
      id: `op-${ops.length + 1}`,
      ...body,
      ...(evidence ? { evidence } : {}),
      ...(why ? { why } : {}),
    } as ChangeOp);
  }
  return { ops, rejected };
}

/**
 * The JSON in a model's answer: the whole text, else what's in a ```json
 * fence, else from the first `{` or `[` to the last `}` or `]`. None: null.
 */
export function parseModelAnswer(answer: string): unknown {
  const tries = [answer.trim()];
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(answer);
  if (fenced) tries.push(fenced[1].trim());
  const first = answer.search(/[[{]/);
  const last = Math.max(answer.lastIndexOf('}'), answer.lastIndexOf(']'));
  if (first >= 0 && last > first) tries.push(answer.slice(first, last + 1));
  for (const attempt of tries) {
    try {
      return JSON.parse(attempt);
    } catch {
      // Try the next reading.
    }
  }
  return null;
}

/** Stored ops read back: kept only when they still read as operations. */
export function storedOps(value: unknown): ChangeOp[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (op): op is ChangeOp =>
      isObject(op) && typeof op.id === 'string' && opKind(op.kind) === op.kind,
  );
}
