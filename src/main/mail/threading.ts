// Threads (docs/plans/email.md › Messages and threads): a message joins the
// thread its server names (Gmail's X-GM-THRID, OBJECTID's THREADID), else
// the one its Message-ID, In-Reply-To and References meet, else the thread
// with the same subject (without `Re:`, `Fwd:`, `[tags]`) among the same
// people within 30 days. Pure; the lookups are the repository's.

import type { MailAddress } from '../../shared/mail';

/** How far apart two messages of one subject still thread together. */
export const SUBJECT_WINDOW = 30 * 24 * 60 * 60_000;

/** `Re:`, `RE[2]:`, `Fwd:`, `Fw:`, and their German / Nordic / Dutch kin. */
const REPLY =
  /^(?:re|fwd?|aw|wg|sv|vs|antw|tr|rif|odp)(?:\[\d{1,4}\])?\s*:\s*/i;
/** `[PAY]`, `[External]`: a list's or a gateway's tag. */
const TAG = /^\[[^\]]{0,64}\]\s*/;

/**
 * A subject without its reply prefixes and tags, spaces collapsed. Each
 * step takes at least one character off, so it stays linear.
 */
function bareSubject(subject: string): string {
  let rest = subject.replace(/\s+/g, ' ').trim();
  for (;;) {
    const prefix = REPLY.exec(rest) ?? TAG.exec(rest);
    if (!prefix) return rest;
    rest = rest.slice(prefix[0].length);
  }
}

/** The subject threads compare: bare, lower case. */
export const subjectKey = (subject: string) =>
  bareSubject(subject).toLowerCase();

/** The subject as a thread shows it: bare, else as it came. */
export const threadSubject = (subject: string) =>
  bareSubject(subject) || subject.trim();

/** Message-IDs in a header (`<a@b> <c@d>`), without brackets, in order, once each. */
export function messageIds(header: string | undefined): string[] {
  if (!header) return [];
  const ids = header.match(/<[^<>\s]{1,512}>/g) ?? [];
  return [...new Set(ids.map((id) => id.slice(1, -1).toLowerCase()))];
}

/** A Message-ID as stored: without brackets, lower case. */
export function messageIdOf(value: string | undefined): string | undefined {
  const id = value?.trim().replace(/^<|>$/g, '').toLowerCase();
  return id || undefined;
}

/** The value of one header in a raw header block (folded lines unfolded). */
export function headerValue(raw: string, name: string): string | undefined {
  const lines = raw.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/);
  const wanted = `${name.toLowerCase()}:`;
  const line = lines.find((l) => l.toLowerCase().startsWith(wanted));
  return line?.slice(wanted.length).trim();
}

export interface ThreadCandidate {
  id: string;
  lastAt: number;
  participants: MailAddress[];
}

/** What the repository finds for a new message. */
export interface ThreadLookups {
  /** The thread the server named, as stored. */
  byProvider(providerId: string): string | undefined;
  /** The thread of a stored message with one of these ids. */
  byMessageIds(ids: string[]): string | undefined;
  /** The thread of a stored message that replies to this id (it came first). */
  byReplyTo(id: string): string | undefined;
  /** Threads with this subject key. */
  bySubject(key: string): ThreadCandidate[];
}

export interface ThreadInput {
  providerId?: string;
  messageId?: string;
  inReplyTo?: string;
  references: string[];
  subject: string;
  date: number;
  people: MailAddress[];
}

/**
 * The stored thread a message belongs to, or undefined for a new one.
 * `me` (the account's addresses) doesn't count as a shared person: the
 * user is on every thread.
 */
export function findThread(
  input: ThreadInput,
  lookups: ThreadLookups,
  me: ReadonlySet<string>,
): string | undefined {
  if (input.providerId) {
    const found = lookups.byProvider(input.providerId);
    if (found) return found;
  }
  const related = [
    ...(input.inReplyTo ? [input.inReplyTo] : []),
    ...input.references,
  ];
  const byIds = related.length ? lookups.byMessageIds(related) : undefined;
  if (byIds) return byIds;
  if (input.messageId) {
    const child = lookups.byReplyTo(input.messageId);
    if (child) return child;
  }
  const key = subjectKey(input.subject);
  if (!key) return undefined;
  const people = new Set(
    input.people.map((p) => p.address).filter((a) => !me.has(a)),
  );
  return lookups
    .bySubject(key)
    .filter(
      (t) =>
        Math.abs(t.lastAt - input.date) <= SUBJECT_WINDOW &&
        t.participants.some((p) => people.has(p.address)),
    )
    .sort((a, b) => b.lastAt - a.lastAt)[0]?.id;
}

/** Everyone on a thread once each, the first name seen kept. */
export function mergePeople(
  known: MailAddress[],
  more: MailAddress[],
): MailAddress[] {
  const byAddress = new Map(known.map((p) => [p.address, p]));
  for (const person of more) {
    const had = byAddress.get(person.address);
    if (!had) byAddress.set(person.address, person);
    else if (!had.name && person.name) byAddress.set(person.address, person);
  }
  return [...byAddress.values()];
}
