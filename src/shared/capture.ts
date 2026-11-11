// Capture (docs/plans/capture.md): a fragment of an email or a chat the user
// chose, sent to Relay (the global shortcut, paste, drop, an .eml file), and
// what can be made of it. Pure: what a capture is, what is read from its
// text (its source, an email's headers, a chat's speakers, the issue keys it
// names) and the words each action writes. Main, MCP, skills and the window
// make these the same way.

import { formatDayMonth } from './format';
import { issueKeyProject, issueKeysIn } from './issue-key';

/** Where a capture came from, as far as its text tells. */
export type CaptureSource = 'email' | 'chat' | 'other';

export const CAPTURE_SOURCES: readonly CaptureSource[] = [
  'email',
  'chat',
  'other',
];

/** One message of a copied conversation: who, when (as written), what. */
export interface ChatLine {
  who: string;
  at?: string;
  text: string;
}

/** What a capture's text says about itself, when it says it. */
export interface CaptureMeta {
  /** An email's headers, as written (`Ana Pop <ana@northwind.example>`). */
  from?: string;
  to?: string;
  cc?: string;
  subject?: string;
  /** The email's date as written (`Tue, 4 Nov 2026 10:12`). */
  date?: string;
  /** A chat's speakers, in the order they first speak. */
  speakers?: string[];
  /** A chat's messages, when its lines say who spoke. */
  lines?: ChatLine[];
}

/** Something made from a capture: kept so its panel and rail say so. */
export interface CaptureAction {
  kind: 'comment' | 'draft' | 'knowledge';
  /** The issue commented on, or the draft made. */
  key?: string;
  at: number;
}

export interface Capture {
  /** `cap-<uuid>`. */
  id: string;
  /** Plain text only: HTML is turned to text in main and never kept. */
  text: string;
  source: CaptureSource;
  meta: CaptureMeta;
  createdAt: number;
  /** The issue keys its text names, in order, once each. */
  keys: string[];
  /** Its context: the issue it's linked to (local), its epic, its project. */
  issueKey: string | null;
  epicKey: string | null;
  projectKey: string | null;
  actions: CaptureAction[];
}

/** A capture as a list or the rail shows it. */
export interface CaptureSummary {
  id: string;
  title: string;
  source: CaptureSource;
  /** Who wrote it: the sender, or the chat's speakers. */
  who: string | null;
  createdAt: number;
  issueKey: string | null;
  keys: string[];
  excerpt: string;
  /** In product knowledge's log (Save to knowledge). */
  saved: boolean;
  /** What was made of it, as its panel says it ("Commented on NW-112"). */
  made: string[];
}

/**
 * The seam for skills and agents (docs/plans/capture.md › Later): a
 * capture's text and everything known around it, in one shape a skill (or
 * a change set's proposer) reads. Plain text, short fields: the built-in
 * local model reads it as well as Claude does.
 */
export interface CaptureContext {
  id: string;
  source: CaptureSource;
  title: string;
  /** "From Email · Ana Pop · 4 Nov". */
  attribution: string;
  who: string | null;
  /** The date it was written, as written, else when it was captured. */
  date: string;
  text: string;
  meta: CaptureMeta;
  /** Issue keys the text names. */
  keys: string[];
  /** What the user set it in: the linked issue, its epic and project. */
  issueKey: string | null;
  epicKey: string | null;
  projectKey: string | null;
  createdAt: number;
  /** The same as one plain block, for a prompt. */
  prompt: string;
}

/** CRLF to LF, no trailing spaces, at most one blank line in a row, trimmed. */
export function normalizeCaptureText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/ /g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const HEADER =
  /^(From|Sent|Date|To|Cc|Subject|Von|Gesendet|An|Betreff|De|Envoyé|À|Objet):[ \t]*(.*)$/i;

const HEADER_NAMES: Record<string, keyof CaptureMeta> = {
  from: 'from',
  von: 'from',
  de: 'from',
  sent: 'date',
  date: 'date',
  gesendet: 'date',
  envoyé: 'date',
  to: 'to',
  an: 'to',
  à: 'to',
  cc: 'cc',
  subject: 'subject',
  betreff: 'subject',
  objet: 'subject',
};

/**
 * An email's header block as Outlook and most clients copy it (`From:`,
 * `Sent:`, `To:`, `Subject:`), at the top of the text; the body after it.
 * Null when the text doesn't open with at least a sender and one more.
 */
export function readEmailHeaders(
  text: string,
): { meta: CaptureMeta; body: string } | null {
  const lines = text.split('\n');
  let at = 0;
  while (at < lines.length && !lines[at].trim()) at++;
  const meta: CaptureMeta = {};
  let found = 0;
  let last: keyof CaptureMeta | null = null;
  for (; at < lines.length; at++) {
    const line = lines[at];
    const header = HEADER.exec(line.trim());
    if (header) {
      const name = HEADER_NAMES[header[1].toLowerCase()];
      if (name && name !== 'speakers' && name !== 'lines' && !meta[name]) {
        meta[name] = header[2].trim();
        found++;
        last = name;
      }
      continue;
    }
    // A long To: or Cc: goes on, indented.
    if (last && /^[ \t]+\S/.test(line) && (last === 'to' || last === 'cc')) {
      meta[last] = `${meta[last]} ${line.trim()}`;
      continue;
    }
    break;
  }
  if (!meta.from || found < 2) return null;
  return { meta, body: lines.slice(at).join('\n').trim() };
}

const TIME = String.raw`\d{1,2}[:.]\d{2}(?:[  ]?[AaPp][Mm])?`;
/** A person's name as chats show it: one to four words, starting capitalised. */
const NAME = String.raw`\p{Lu}[\p{L}\p{M}'’.-]*(?:[ ][\p{L}\p{M}'’.()-]+){0,3}`;

/** `[10:32 AM] Ana Pop: text`, `[10:32] Ana Pop` (Teams' copy). */
const BRACKETED = new RegExp(
  String.raw`^\[(?:[^\]]*?\s)?(${TIME})\]\s*(${NAME})(?::\s*(.*))?$`,
  'u',
);
/** `Ana Pop  10:32 AM` (Slack's), `Ana Pop, 10:32` (Teams'), `Ana Pop — 10:32`. */
const NAME_TIME = new RegExp(
  String.raw`^(${NAME})(?:,|\s+[—–-])?\s+(?:(?:Today|Yesterday|\d{1,2}/\d{1,2}(?:/\d{2,4})?)\s+)?(?:at\s+)?(${TIME})$`,
  'u',
);
/** `Ana Pop: text`, the plainest. */
const NAME_COLON = new RegExp(String.raw`^(${NAME}):\s+(\S.*)$`, 'u');

/**
 * A copied conversation's messages, when its lines say who spoke: Teams'
 * `[10:32] Ana Pop`, Slack's `Ana Pop  10:32 AM` over the message, or
 * `Ana Pop: message` lines. Empty when fewer than two lines read so (one
 * `Name: text` line is any sentence).
 */
export function readChatLines(text: string): ChatLine[] {
  const out: ChatLine[] = [];
  let open: ChatLine | null = null;
  let headers = 0;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const bracketed = BRACKETED.exec(line);
    const named = bracketed ? null : NAME_TIME.exec(line);
    if (bracketed || named) {
      headers++;
      open = bracketed
        ? {
            who: bracketed[2].trim(),
            at: bracketed[1],
            text: bracketed[3] ?? '',
          }
        : { who: named![1].trim(), at: named![2], text: '' };
      out.push(open);
      continue;
    }
    const colon = NAME_COLON.exec(line);
    if (colon && colon[1].split(' ').length <= 3) {
      headers++;
      open = { who: colon[1], text: colon[2] };
      out.push(open);
      continue;
    }
    if (open) open.text = open.text ? `${open.text}\n${line}` : line;
  }
  if (headers < 2) return [];
  return out.map((one) => ({ ...one, text: one.text.trim() }));
}

/** What a capture's text tells of itself: its source and what was read. */
export function readCapture(text: string): {
  source: CaptureSource;
  meta: CaptureMeta;
} {
  const email = readEmailHeaders(text);
  if (email) return { source: 'email', meta: email.meta };
  const lines = readChatLines(text);
  if (lines.length > 0) {
    const speakers = [...new Set(lines.map((line) => line.who))];
    return { source: 'chat', meta: { speakers, lines } };
  }
  return { source: 'other', meta: {} };
}

/** `Re:`, `Fwd:`, `AW:`, `[EXT]` and the like, off a subject. */
export function cleanSubject(subject: string): string {
  let text = subject.trim();
  for (;;) {
    const next = text
      .replace(/^(?:re|fw|fwd|aw|wg|tr|sv|vs)\s*(?:\[\d+\])?\s*:\s*/i, '')
      .replace(/^\[[^\]]{1,20}\]\s*/, '');
    if (next === text) return text;
    text = next;
  }
}

/** A name without its address: `Ana Pop <ana@x>` → `Ana Pop`. */
export function personName(from: string): string {
  const named = /^\s*"?([^"<]+?)"?\s*<[^>]+>\s*$/.exec(from);
  if (named) return named[1].trim();
  const bare = /^\s*<?([^@<>\s]+)@[^>]+>?\s*$/.exec(from);
  return bare ? bare[1] : from.trim();
}

const TITLE_MAX = 90;

const cut = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

/** The words without a copied header block, for titles and quotes. */
function bodyOf(capture: Pick<Capture, 'text' | 'source'>): string {
  if (capture.source !== 'email') return capture.text;
  return readEmailHeaders(capture.text)?.body ?? capture.text;
}

/** What a capture is about: its subject, a chat's first words, its first line. */
export function captureTitle(
  capture: Pick<Capture, 'text' | 'source' | 'meta'>,
): string {
  if (capture.meta.subject)
    return cut(cleanSubject(capture.meta.subject), TITLE_MAX);
  const first = capture.meta.lines?.find((line) => line.text);
  if (first) return cut(first.text.split('\n')[0], TITLE_MAX);
  const line = bodyOf(capture)
    .split('\n')
    .find((one) => one.trim());
  return cut(line?.trim() ?? 'Capture', TITLE_MAX);
}

/** Who wrote it: the sender's name, or up to three speakers. */
export function captureWho(capture: Pick<Capture, 'meta'>): string | null {
  if (capture.meta.from) return personName(capture.meta.from);
  const speakers = capture.meta.speakers ?? [];
  if (speakers.length === 0) return null;
  return speakers.length <= 3
    ? speakers.join(', ')
    : `${speakers.slice(0, 2).join(', ')} and ${speakers.length - 2} more`;
}

export const SOURCE_LABELS: Record<CaptureSource, string> = {
  email: 'Email',
  chat: 'Chat',
  other: 'Text',
};

/** When it was written: the email's date as written, else the capture's day. */
export function captureDate(capture: Pick<Capture, 'meta' | 'createdAt'>) {
  return capture.meta.date?.trim() || formatDayMonth(capture.createdAt);
}

/** "From Email · Ana Pop · Tue, 4 Nov 2026 10:12". */
export function captureAttribution(
  capture: Pick<Capture, 'meta' | 'source' | 'createdAt'>,
): string {
  const who = captureWho(capture);
  return [
    `From ${SOURCE_LABELS[capture.source]}`,
    ...(who ? [who] : []),
    captureDate(capture),
  ].join(' · ');
}

/** Its text as Markdown quoted lines, blank lines kept as `>`. */
export function quoteMarkdown(text: string): string {
  return text
    .split('\n')
    .map((line) => (line.trim() ? `> ${line}` : '>'))
    .join('\n');
}

/**
 * A comment made from a capture (Markdown): who said it and when, then the
 * words quoted. An email's copied headers stay out (the line says them).
 */
export function captureComment(
  capture: Pick<Capture, 'text' | 'source' | 'meta' | 'createdAt'>,
): string {
  const subject = capture.meta.subject
    ? ` · “${cleanSubject(capture.meta.subject)}”`
    : '';
  return `_${captureAttribution(capture)}${subject}_\n\n${quoteMarkdown(bodyOf(capture))}`;
}

/** A new issue's title and description made from a capture. */
export function captureDraft(
  capture: Pick<Capture, 'text' | 'source' | 'meta' | 'createdAt'>,
): { summary: string; description: string } {
  return {
    summary: captureTitle(capture),
    description: captureComment(capture),
  };
}

/** The project a new issue from it goes in, when its context names one. */
export function captureProject(
  capture: Pick<Capture, 'projectKey' | 'issueKey' | 'epicKey' | 'keys'>,
  followed: readonly string[],
): string | null {
  const named = [capture.issueKey, capture.epicKey, ...capture.keys].find(
    (key): key is string => !!key,
  );
  if (capture.projectKey) return capture.projectKey;
  if (named) {
    const project = issueKeyProject(named);
    if (followed.length === 0 || followed.includes(project)) return project;
  }
  return followed[0] ?? (named ? issueKeyProject(named) : null);
}

/** The issues a capture points at first: the one it's linked to, then those it names. */
export function captureTargets(
  capture: Pick<Capture, 'issueKey' | 'keys'>,
): string[] {
  return [...new Set([capture.issueKey, ...capture.keys])].filter(
    (key): key is string => !!key,
  );
}

/**
 * The issue a skill run on a capture is about: the one it's linked to,
 * else the only one its text names; with several or none, null (the
 * Assistant asks which, or runs on no issue).
 */
export function captureSkillIssue(
  capture: Pick<Capture, 'issueKey' | 'keys'>,
): string | null {
  if (capture.issueKey) return capture.issueKey;
  return capture.keys.length === 1 ? capture.keys[0] : null;
}

/** The issue keys a text names (the one pattern, shared/issue-key.ts). */
export const captureKeys = (text: string) => issueKeysIn(text);

/** A capture's first words, on one line. */
export function captureExcerpt(
  capture: Pick<Capture, 'text' | 'source'>,
  max = 160,
): string {
  return cut(bodyOf(capture).replace(/\s+/g, ' ').trim(), max);
}

export function captureSummary(capture: Capture): CaptureSummary {
  return {
    id: capture.id,
    title: captureTitle(capture),
    source: capture.source,
    who: captureWho(capture),
    createdAt: capture.createdAt,
    issueKey: capture.issueKey,
    keys: capture.keys,
    excerpt: captureExcerpt(capture),
    saved: capture.actions.some((action) => action.kind === 'knowledge'),
    made: capture.actions.map(actionText),
  };
}

/** The seam for skills: a capture and its context in one shape. */
export function captureContext(capture: Capture): CaptureContext {
  const who = captureWho(capture);
  const title = captureTitle(capture);
  const date = captureDate(capture);
  const lines = [
    `Source: ${SOURCE_LABELS[capture.source]}`,
    ...(who ? [`From: ${who}`] : []),
    `Date: ${date}`,
    ...(capture.meta.subject ? [`Subject: ${capture.meta.subject}`] : []),
    ...(capture.keys.length
      ? [`Issues named: ${capture.keys.join(', ')}`]
      : []),
    ...(capture.issueKey ? [`Linked to: ${capture.issueKey}`] : []),
    ...(capture.epicKey ? [`Epic: ${capture.epicKey}`] : []),
    ...(capture.projectKey ? [`Project: ${capture.projectKey}`] : []),
    '---',
    bodyOf(capture),
  ];
  return {
    id: capture.id,
    source: capture.source,
    title,
    attribution: captureAttribution(capture),
    who,
    date,
    text: capture.text,
    meta: capture.meta,
    keys: capture.keys,
    issueKey: capture.issueKey,
    epicKey: capture.epicKey,
    projectKey: capture.projectKey,
    createdAt: capture.createdAt,
    prompt: lines.join('\n'),
  };
}

/** The Inbox item of a capture. */
export const captureItemId = (id: string) => `capture:${id}`;

/** A capture's id from its Inbox item's, else null. */
export const captureIdOf = (itemId: string) =>
  itemId.startsWith('capture:') ? itemId.slice('capture:'.length) : null;

/** The knowledge log's item of a capture (docs/plans/product-knowledge.md). */
export const captureKnowledgeId = (id: string) => `capture:${id}`;

/** What a capture's panel says was made of it: "Commented on NW-112". */
export function actionText(action: CaptureAction): string {
  switch (action.kind) {
    case 'comment':
      return `Commented on ${action.key ?? 'an issue'}`;
    case 'draft':
      return `Drafted ${action.key ?? 'an issue'}`;
    case 'knowledge':
      return 'Saved to knowledge';
  }
}

/** Untrusted input (IPC, MCP, stored JSON) as a source, else `other`. */
export const normalizeSource = (value: unknown): CaptureSource =>
  CAPTURE_SOURCES.includes(value as CaptureSource)
    ? (value as CaptureSource)
    : 'other';
