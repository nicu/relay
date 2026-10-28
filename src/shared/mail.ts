// Mail as a source beside Jira (docs/plans/email.md): the account's
// settings, the `mail.status` store, and the threads and messages the data
// hooks read. Main reads the mailbox; windows only see what it stored, as
// plain text.

import type {
  Analysis,
  MailFacts,
  Reference,
  ToneValue,
  UrgencyValue,
} from './analysis';
import { formatDay } from './format';

/** A person on a message: `Ana Lee <ana@client.com>`. */
export interface MailAddress {
  name?: string;
  /** Lower case. */
  address: string;
}

/** `Ana Lee`, else the address. */
export const addressName = (address: MailAddress) =>
  address.name || address.address;

/** The domain of an address, lower case: `client.com`. */
export const addressDomain = (address: string) =>
  address.slice(address.lastIndexOf('@') + 1).toLowerCase();

/** Where mail comes from: Gmail through its API (Microsoft Graph later). */
export type MailProvider = 'gmail';

/**
 * Settings › Mail, kept as preference `mail` (changed only through the
 * `mail.*` commands). The sign-in's refresh token is in the keychain, never
 * here. The OAuth client is the build's (main/mail/gmail/oauth.ts).
 */
export interface MailSettings {
  provider: MailProvider;
  /** The signed-in address. Empty: no account. */
  account: string;
  /** The labels to watch, by name as Gmail lists them (`INBOX`, `Clients/Acme`). */
  labels: string[];
  /** How far back the first sign-in reads. */
  backfillDays: number;
}

export const BACKFILL_DAYS = [7, 14, 30, 90] as const;

export const DEFAULT_MAIL_SETTINGS: MailSettings = {
  provider: 'gmail',
  account: '',
  labels: ['INBOX'],
  backfillDays: 30,
};

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

/**
 * Coerces stored or sent settings; unknown values fall back to the
 * defaults.
 */
export function normalizeMailSettings(value: unknown): MailSettings {
  const v = (value ?? {}) as Partial<Record<keyof MailSettings, unknown>>;
  const d = DEFAULT_MAIL_SETTINGS;
  const listed = Array.isArray(v.labels) ? v.labels : [];
  const labels = [...new Set(listed.map(text).filter(Boolean))];
  return {
    provider: 'gmail',
    account: text(v.account).toLowerCase(),
    labels: labels.length > 0 ? labels : d.labels,
    backfillDays: BACKFILL_DAYS.includes(v.backfillDays as 30)
      ? (v.backfillDays as number)
      : d.backfillDays,
  };
}

/** Gmail's system labels worth watching, as Gmail shows them. */
export const GMAIL_SYSTEM_LABELS: Record<string, string> = {
  INBOX: 'Inbox',
  STARRED: 'Starred',
  IMPORTANT: 'Important',
};

/** A watched label as shown: `Inbox` for `INBOX`, the user's own as named. */
export const labelName = (path: string) => GMAIL_SYSTEM_LABELS[path] ?? path;

/**
 * Google's guide to creating an OAuth client, which Settings › Mail links
 * while there's none (Relay's own steps: docs/plans/email.md › Gmail setup).
 */
export const GMAIL_SETUP_URL =
  'https://developers.google.com/workspace/guides/create-credentials#desktop-app';

/** A folder (a Gmail label) as the server lists it. */
export interface MailServerFolder {
  /** What's watched and what intake rules' Folder compares: the label's name. */
  path: string;
  /** As shown: `Inbox` for `INBOX`. */
  name: string;
  /** `\Sent`, `\Inbox`, `\Trash`… */
  specialUse?: string;
}

/** What a watched folder is for: read as mail, or the user's own replies. */
export type MailFolderRole = 'watch' | 'sent';

export interface MailFolderStatus {
  path: string;
  role: MailFolderRole;
  /** Envelopes stored from it (removed ones not counted). */
  messages: number;
  lastSyncAt: number | null;
}

/**
 * Whether this build ships an OAuth client to sign in with; none until a
 * Workspace admin creates one (docs/plans/email.md › Gmail setup).
 */
export type MailClientSource = 'build' | 'none';

/** Store `mail.status`: the title bar's and Settings › Mail's. */
export interface MailStatus {
  /** Signed in, and Google answered the last request. */
  connected: boolean;
  /** The signed-in address, while an account is set up (connected or not). */
  account?: string;
  folders: MailFolderStatus[];
  syncing: boolean;
  lastSyncAt?: number;
  /** Why the last sign-in or sync failed, in words; cleared by the next that works. */
  error?: string;
  client: MailClientSource;
  /** Waiting for the browser's sign-in. */
  signingIn: boolean;
  /**
   * Google refused the stored sign-in (revoked, the password changed, the
   * app removed): nothing is read until the user signs in again, and
   * nothing stored is lost.
   */
  signInAgain: boolean;
}

export const NO_MAIL_STATUS: MailStatus = {
  connected: false,
  folders: [],
  syncing: false,
  client: 'none',
  signingIn: false,
  signInAgain: false,
};

/** Whether intake rules read a message: picked ones get their body fetched. */
export type MailIntake = 'pending' | 'picked' | 'skipped';

/**
 * A link between a thread and Jira: `auto` for tier 1 (linked at once);
 * `suggested` for tiers 2 and 3, waiting on the user, who `confirmed` or
 * `dismissed` it (dismissed ones don't come back).
 */
export type MailLinkState = 'auto' | 'suggested' | 'confirmed' | 'dismissed';

export interface MailLink {
  /** `issue`, `epic`, `component`… as the analyzer names its references. */
  targetKind: string;
  /** An issue key, a component name. */
  targetId: string;
  /** 1 certain, 2 likely, 3 possible (docs/plans/text-analysis.md). */
  tier: number;
  state: MailLinkState;
  /** Why: the analyzer's evidence, as it stored it. */
  evidence: unknown;
}

/** One link of a thread, by what it names (`mail.confirmLink`, `mail.dismissLink`). */
export interface MailLinkTarget {
  threadId: string;
  targetKind: string;
  targetId: string;
}

/** A tier 2 or 3 reference waiting for Confirm or Dismiss. */
export const isSuggestedLink = (link: MailLink) => link.state === 'suggested';

/** An attachment as listed: its content is fetched only when opened. */
export interface MailAttachment {
  name: string;
  size: number;
  /** The body part that holds it (Gmail's part id). */
  part: string;
}

/**
 * A thread as the Mail page lists it. The roll-up columns are filled by
 * the analyzer (docs/plans/text-analysis.md); null until then.
 */
export interface MailThreadSummary {
  id: string;
  subject: string;
  participants: MailAddress[];
  /** The newest message's date (epoch ms). */
  lastAt: number;
  /** Its newest message's sender. */
  from?: MailAddress;
  messageCount: number;
  /** Every message is gone from the server: a stub kept for its links. */
  removed: boolean;
  /** The links not dismissed, tier 1 first. */
  links: MailLink[];
  /** The latest message from someone else that asks the user, until answered. */
  openAction: MailOpenAction | null;
  urgency: UrgencyValue | null;
  tone: ToneValue | null;
  /** YYYY-MM-DD. */
  due: string | null;
  /** The latest message's main ideas, verbatim. */
  gist: string[] | null;
  /** Every message's references, tier 1 first. */
  refs: Reference[] | null;
  /** When the user's reply (from Sent) answered it. */
  answeredAt: number | null;
}

export interface MailMessage {
  id: string;
  threadId: string;
  folder: string;
  /** From the user's Sent folder: their own reply. */
  sent: boolean;
  from?: MailAddress;
  to: MailAddress[];
  cc: MailAddress[];
  subject: string;
  date: number;
  intake: MailIntake;
  /** Plain text; null when it wasn't read (not picked) or is gone. */
  text: string | null;
  attachments: MailAttachment[];
  /** Gone from the server (deleted or moved out of the watched folders). */
  removed: boolean;
  /** The analyzer's reading of `text`; null until analysed or when not read. */
  analysis: Analysis | null;
}

/** What a thread still asks of the user, and the sentence that asks it. */
export interface MailOpenAction {
  messageId: string;
  from?: MailAddress;
  /** The asking sentence, verbatim. */
  evidence: string;
}

export interface MailThreadDetail extends MailThreadSummary {
  /** Oldest first. */
  messages: MailMessage[];
  /** Every link, dismissed ones too (they don't come back). */
  allLinks: MailLink[];
}

/** One message an intake rule's dry run picks, for its Preview. */
export interface MailIntakeExample {
  id: string;
  folder: string;
  from?: MailAddress;
  subject: string;
  date: number;
}

/** An intake rule's dry run: "picks 42 of 1 310 messages" (last 30 days). */
export interface MailIntakePreview {
  /** What the rule picks, in its place among the others. */
  picks: number;
  /** The envelopes looked at. */
  of: number;
  days: number;
  /** The newest of its picks. */
  examples: MailIntakeExample[];
}

/**
 * A thread as a model may see it (docs/plans/email.md › The LLM boundary):
 * its id, dates, linked keys and `MailFacts`, never a word of its mail (no
 * subject, sender, sentence or evidence).
 */
export interface MailThreadFacts {
  threadId: string;
  /** The newest message's date (epoch ms). */
  lastAt: number;
  /** Issue and epic keys it is linked to (`auto` or `confirmed`), tier 1 first. */
  issues: string[];
  /** It still asks the user something (its open action, until answered). */
  actionRequired: boolean;
  /** The nearest due day, YYYY-MM-DD. */
  due?: string;
  /** Its newest analysed message's facts; null while none is analysed. */
  latest: MailFacts | null;
}

/** One analysed message of a thread, as a model may see it. */
export interface MailMessageFacts {
  /** Epoch ms. */
  date: number;
  facts: MailFacts;
}

/** What `mailThreadFacts` narrows to. */
export interface MailFactsFilter {
  /** Threads with a message since (epoch ms). */
  since?: number;
  /** Linked to this issue or epic (`auto` or `confirmed`). */
  issue?: string;
  /** Only threads that still ask the user something. */
  actionRequired?: boolean;
  /** At most this many, newest first (default 50). */
  limit?: number;
}

/**
 * What Relay proposes from a mail (docs/plans/email.md › Proposals), from
 * extraction only, never a model: the title is the thread's subject (kept
 * without `Re:`, `Fwd:` and tags), the body the message's main ideas
 * quoted, then `From: sender · date`. Markdown, for a draft's description
 * or a comment.
 */
export function mailProposalText(source: {
  subject: string;
  ideas: string[];
  from?: MailAddress;
  date: number;
}): { title: string; body: string } {
  const quoted = source.ideas
    .map((idea) => idea.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((idea) => `> ${idea}`)
    .join('\n>\n');
  const from = `From: ${source.from ? addressName(source.from) : 'Unknown sender'} · ${formatDay(source.date, { year: true })}`;
  return {
    title: source.subject.trim() || '(no subject)',
    body: quoted ? `${quoted}\n\n${from}` : from,
  };
}

/**
 * A thread's proposal text by hand (`mail.createIssue`, `mail.comment`):
 * its gist, the newest message's main ideas, and who wrote that one.
 */
export const threadProposalText = (thread: MailThreadSummary) =>
  mailProposalText({
    subject: thread.subject,
    ideas: thread.gist ?? [],
    from: thread.from,
    date: thread.lastAt,
  });

/**
 * A thread in Gmail on the web, in the signed-in account (`/u/<address>`
 * picks it among several): by Gmail's thread id, else by its message's
 * Message-ID (`rfc822msgid:`, which Gmail opens at that message).
 */
export function gmailUrl(
  address: string,
  where: { threadId?: string | null; messageId?: string | null },
): string | null {
  // The address as Gmail writes it there: its `@` plain.
  const account = encodeURIComponent(address).replace('%40', '@');
  const base = `https://mail.google.com/mail/u/${account}/`;
  if (where.threadId)
    return `${base}#all/${encodeURIComponent(where.threadId)}`;
  if (where.messageId) {
    return `${base}#search/${encodeURIComponent(`rfc822msgid:${where.messageId}`)}`;
  }
  return null;
}

/** A message in Apple Mail (macOS), by its Message-ID: `message://%3C…%3E`. */
export const appleMailUrl = (messageId: string) =>
  `message://${encodeURIComponent(`<${messageId}>`)}`;
