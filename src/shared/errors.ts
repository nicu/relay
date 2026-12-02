// The error log (docs/data-layer.md › Error log): every error the app met,
// kept so it can be read again on the Errors page, by `get_errors` or in a
// bug report. Main writes it (`context.errors.record`); this file holds what
// every side shares: the shapes, the redaction of secrets, the report text.

import type { Page, PageParams } from './data/params';

/** Where an error came from. */
export const ERROR_SOURCES = [
  'outbox',
  'sync',
  'plugin',
  'assistant',
  'mcp',
  'outbound',
  'rules',
  'auth',
  'data',
  'search',
  'notification',
] as const;

export type ErrorSource = (typeof ERROR_SOURCES)[number];

/** The source as the page names it. */
export const ERROR_SOURCE_LABELS: Record<ErrorSource, string> = {
  outbox: 'Jira refusal',
  sync: 'Sync',
  plugin: 'Plugin',
  assistant: 'Assistant',
  mcp: 'MCP',
  outbound: 'Link',
  rules: 'Rules',
  auth: 'Sign-in',
  data: 'Data',
  search: 'Jira search',
  notification: 'Notification',
};

/** What any thrown value says: an error's message, anything else as text. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * What happened next: `succeeded` (tried again and it worked), `discarded`
 * (the change was dropped), `restarted` (the plugin was), `dismissed` (let
 * go). None: still failing, or nothing more is known.
 */
export type ErrorResolution =
  | 'succeeded'
  | 'discarded'
  | 'restarted'
  | 'dismissed';

export const ERROR_RESOLUTION_LABELS: Record<ErrorResolution, string> = {
  succeeded: 'Tried again and succeeded',
  discarded: 'Discarded',
  restarted: 'Restarted',
  dismissed: 'Dismissed',
};

/** What an error carries besides its message, by source. Every field optional. */
export interface ErrorDetails {
  /** An outbox op's id, for Retry and Discard. */
  opId?: number;
  /** The op's kind (`issue.create`) and label ("New issue in APP"). */
  kind?: string;
  label?: string;
  /** What the op sent, redacted and shortened. */
  payload?: string;
  /** Jira's HTTP status. */
  status?: number;
  /** How many times it was sent. */
  attempts?: number;
  /** A sync topic (`list:assigned`). */
  topic?: string;
  /** A plugin's id, for Restart. */
  plugin?: string;
  /** The process crashed or hung (not one command failing). */
  crashed?: boolean;
  /** An Assistant chat. */
  conversationId?: string;
  reason?: string;
  /** A link refused, without its query string. */
  url?: string;
  /** Anything else worth reading, redacted. */
  extra?: Record<string, string | number | boolean>;
}

/** One error as stored. */
export interface ErrorEntry {
  id: number;
  /** When it first happened (epoch ms). */
  at: number;
  /** When it last happened: the same error again bumps `count`. */
  lastAt: number;
  count: number;
  source: ErrorSource;
  /** The issue it was about. */
  key: string | null;
  /** The command, tool, topic or plugin it was about. */
  command: string | null;
  /** As Jira or the app said it. */
  message: string;
  details: ErrorDetails;
  resolution: ErrorResolution | null;
  resolvedAt: number | null;
  /** Shown on the Errors page since it last happened. */
  seen: boolean;
}

/** What `context.errors.record` takes. */
export interface NewError {
  source: ErrorSource;
  key?: string | null;
  command?: string | null;
  message: string;
  details?: ErrorDetails;
  /**
   * What it's about, to update it later (`outbox:12`, `sync:inbox`,
   * `plugin:csv`): the same unresolved ref and message again counts once more
   * instead of adding a row, and `resolve(ref)` closes it.
   */
  ref?: string;
}

/** The `errors` query's params: newest first, a page at a time. */
export interface ErrorsQuery extends PageParams {
  /** That one error alone. */
  id?: number;
  source?: ErrorSource;
  /** Only those that last happened at or after this (epoch ms). */
  since?: number;
  /** Only those about this issue. */
  key?: string;
  // `before`: the page after the one that ended with this id; `limit`:
  // at most this many (default and cap: ERRORS_PAGE).
}

export const ERRORS_PAGE = 200;

export interface ErrorsPage extends Page<ErrorEntry> {
  /** Every error kept, whatever the filter. */
  total: number;
}

// ── Redaction ─────────────────────────────────────────────────────────────

const REDACTED = '[redacted]';
/** Longest text kept in one field. */
const MAX_TEXT = 2000;

/** Keys whose values are secrets, whatever they hold. */
const SECRET_KEY =
  /token|secret|password|passwd|authorization|cookie|api[-_]?key|credential|session|signature|private/i;

const TEXT_RULES: [RegExp, string][] = [
  // A user name and password in a URL.
  [/(\/\/)[^\s/@"'<>]+@/g, `$1${REDACTED}@`],
  // A URL keeps its address; its query string and fragment can carry tokens.
  [
    /\b((?:https?|wss?|[a-z][a-z0-9+.-]*):\/\/[^\s?#"'<>]+)[?#][^\s"'<>]*/gi,
    '$1?…',
  ],
  // Authorization header values.
  [/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{6,}/g, `$1 ${REDACTED}`],
  // key=value and "key": "value" pairs named like a secret.
  [
    /\b([\w-]*(?:token|secret|password|passwd|api[-_]?key|authorization|cookie|credential)[\w-]*)(["']?\s*[:=]\s*["']?)[^\s"'&,;}]+/gi,
    `$1$2${REDACTED}`,
  ],
  // Atlassian API tokens, JWTs, OpenAI / Anthropic style keys.
  [/\bATATT[A-Za-z0-9_=-]{10,}/g, REDACTED],
  [/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, REDACTED],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, REDACTED],
];

/** Long runs of letters and digits that aren't a hex hash (a commit's sha). */
const OPAQUE = /\b[A-Za-z0-9_-]{32,}\b/g;

function redactOpaque(text: string) {
  return text.replace(OPAQUE, (run) =>
    /^[0-9a-f]+$/i.test(run) || !/\d/.test(run) || !/[A-Za-z]/.test(run)
      ? run
      : REDACTED,
  );
}

/** A text with what could be a secret taken out, and shortened. */
export function redactText(text: string): string {
  let out = text;
  for (const [pattern, replacement] of TEXT_RULES)
    out = out.replace(pattern, replacement);
  out = redactOpaque(out);
  return out.length > MAX_TEXT ? `${out.slice(0, MAX_TEXT)}…` : out;
}

/** Any value with secrets taken out: secret-named keys, then every text. */
export function redact(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return redactText(value);
  if (depth > 6 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value))
    return value.slice(0, 50).map((one) => redact(one, depth + 1));
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, one]) => [
      key,
      SECRET_KEY.test(key) ? REDACTED : redact(one, depth + 1),
    ]),
  );
}

/**
 * A link as the log keeps it: scheme, host and path, never its user, query
 * or fragment; text that isn't a URL, redacted and cut short.
 */
export function redactUrl(url: unknown): string {
  if (typeof url !== 'string') return String(url);
  try {
    const parsed = new URL(url.trim());
    const host = parsed.host ? `//${parsed.host}` : '';
    return redactText(`${parsed.protocol}${host}${parsed.pathname}`).slice(
      0,
      200,
    );
  } catch {
    return redactText(url.slice(0, 80));
  }
}

/**
 * An error's text as it may be kept or sent anywhere outside the error log
 * (an op's, a topic's, a request's, a read's): redacted as `record` does;
 * no text stays none.
 */
export function redactErrorText(text: string): string;
export function redactErrorText(
  text: string | null | undefined,
): string | null | undefined;
export function redactErrorText(text: string | null | undefined) {
  return typeof text === 'string' ? redactText(text) : text;
}

/** An op's payload as a short redacted summary (JSON, cut). */
export function payloadSummary(payload: unknown): string | undefined {
  if (payload === null || payload === undefined) return undefined;
  const text = JSON.stringify(redact(payload));
  if (!text || text === '{}') return undefined;
  return text.length > 600 ? `${text.slice(0, 600)}…` : text;
}

/** A new error, every text in it redacted: what is stored. */
export function redactError(error: NewError): NewError {
  return {
    ...error,
    message: redactText(error.message || 'Something went wrong.'),
    key: error.key ?? null,
    command: error.command ? redactText(error.command) : null,
    details: (redact(error.details ?? {}) ?? {}) as ErrorDetails,
  };
}

// ── Reading ───────────────────────────────────────────────────────────────

/** Where an error stands now, in words. */
export function errorOutcome(entry: Pick<ErrorEntry, 'resolution' | 'source'>) {
  if (entry.resolution) return ERROR_RESOLUTION_LABELS[entry.resolution];
  return entry.source === 'outbox' || entry.source === 'sync'
    ? 'Still failing'
    : null;
}

/** The facts the detail pane lists, in order: label, then value. */
export function errorFacts(entry: ErrorEntry): [string, string][] {
  const d = entry.details;
  const facts: [string, string][] = [
    ['Source', ERROR_SOURCE_LABELS[entry.source]],
  ];
  if (entry.key) facts.push(['Issue', entry.key]);
  if (entry.command) facts.push(['About', entry.command]);
  if (d.label) facts.push(['Change', d.label]);
  if (d.status !== undefined) facts.push(['HTTP status', String(d.status)]);
  if (d.attempts !== undefined) facts.push(['Attempts', String(d.attempts)]);
  if (d.topic) facts.push(['Topic', d.topic]);
  if (d.plugin) facts.push(['Plugin', d.plugin]);
  if (d.url) facts.push(['Link', d.url]);
  if (d.reason) facts.push(['Reason', d.reason]);
  if (entry.count > 1) facts.push(['Times', String(entry.count)]);
  const outcome = errorOutcome(entry);
  if (outcome) facts.push(['Then', outcome]);
  for (const [name, value] of Object.entries(d.extra ?? {}))
    facts.push([name, String(value)]);
  return facts;
}

/** The text Copy details puts on the clipboard, for a bug report. */
export function errorReport(entry: ErrorEntry): string {
  const lines = [
    `Relay error #${entry.id}`,
    `When: ${new Date(entry.at).toISOString()}${
      entry.count > 1
        ? ` (${entry.count} times, last ${new Date(entry.lastAt).toISOString()})`
        : ''
    }`,
    ...errorFacts(entry).map(([name, value]) => `${name}: ${value}`),
    `Message: ${entry.message}`,
  ];
  if (entry.details.payload) lines.push(`Payload: ${entry.details.payload}`);
  return lines.join('\n');
}

/** What can be done about an error, from the Errors page, ⌘K or a plugin. */
export interface ErrorActions {
  /** Its issue, to open. */
  issue: string | null;
  /** The refused change, still waiting: Retry and Discard. */
  opId: number | null;
  /** The plugin, to restart. */
  plugin: string | null;
}

export function errorActions(entry: ErrorEntry): ErrorActions {
  const d = entry.details;
  const waiting =
    entry.source === 'outbox' && entry.resolution === null ? d.opId : undefined;
  return {
    issue: entry.key,
    opId: waiting ?? null,
    plugin: entry.source === 'plugin' && d.plugin ? d.plugin : null,
  };
}
