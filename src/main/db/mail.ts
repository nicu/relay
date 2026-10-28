// Mail's tables (0033_mail.sql, docs/plans/email.md): the account, its
// folders, envelopes, the bodies intake picked, threads and their links.
// Only main reads them; windows get threads through the mail queries.

import type {
  MailAddress,
  MailAttachment,
  MailFolderStatus,
  MailIntake,
  MailLink,
  MailLinkState,
  MailLinkTarget,
  MailMessage,
  MailOpenAction,
  MailThreadDetail,
  MailThreadSummary,
} from '../../shared/mail';
import type {
  Analysis,
  Reference,
  ToneValue,
  UrgencyValue,
} from '../../shared/analysis';
import type { ThreadCandidate, ThreadLookups } from '../mail/threading';
import { transaction, type Database } from './database';

/** Who reads an account: Gmail's API, or the IMAP client built first (unused). */
export type MailAccountProvider = 'gmail' | 'imap';

export interface MailAccountRow {
  id: string;
  provider: MailAccountProvider;
  /** IMAP's server and port; Gmail's API host and 443. */
  host: string;
  port: number;
  /** The address (IMAP: the user name). */
  user: string;
  createdAt: number;
  backfilledAt: number | null;
  /** Gmail: the mailbox's history id the next poll reads changes from. */
  historyId: string | null;
}

export type MailFolderRole = 'watch' | 'sent' | 'off';

export interface MailFolderRow {
  id: string;
  accountId: string;
  /** IMAP's folder path; Gmail's label name. */
  path: string;
  role: MailFolderRole;
  uidValidity: string | null;
  /** IMAP's last UID read; for Gmail, the last number handed out (`nextUid`). */
  lastUid: number;
  syncedAt: number | null;
  /** Gmail's label id (`INBOX`, `Label_12`); null for IMAP. */
  labelId: string | null;
}

/** An envelope as read from the server, before it's stored. */
export interface EnvelopeInput {
  id: string;
  accountId: string;
  folderId: string;
  uidValidity: string;
  uid: number;
  /** Gmail's message id; absent for IMAP. */
  providerId?: string;
  threadId: string;
  messageId?: string;
  inReplyTo?: string;
  references: string[];
  from?: MailAddress;
  to: MailAddress[];
  cc: MailAddress[];
  subject: string;
  sentAt: number;
  size?: number;
  intake: MailIntake;
}

/** A stored envelope with its folder, as intake reads it. */
export interface StoredEnvelope extends EnvelopeInput {
  folder: string;
  role: MailFolderRole;
  pickedBy: string | null;
  removedAt: number | null;
  hasBody: boolean;
}

/** A thread's roll-up, the analyzer's (docs/plans/email.md › Messages and threads). */
export type MailRollUp = Pick<
  MailThreadSummary,
  'openAction' | 'urgency' | 'tone' | 'due' | 'gist' | 'refs'
>;

/** A reference the analyzer found, to keep as a thread's link. */
export interface LinkInput {
  targetKind: string;
  targetId: string;
  tier: number;
  evidence: unknown;
}

/** A live message message rules sent to Inbox. */
export interface MailInboxMessage {
  id: string;
  threadId: string;
  sentAt: number;
  from?: MailAddress;
  subject: string;
  ruleIds: string[];
}

export interface BodyInput {
  text: string;
  size: number;
  attachments: MailAttachment[];
}

interface MessageRow {
  id: string;
  account_id: string;
  folder_id: string;
  uid_validity: string;
  uid: number;
  provider_id: string | null;
  thread_id: string;
  message_id: string | null;
  in_reply_to: string | null;
  refs: string;
  from_name: string | null;
  from_address: string | null;
  to_addrs: string;
  cc_addrs: string;
  subject: string;
  sent_at: number;
  size: number | null;
  intake: string;
  picked_by: string | null;
  removed_at: number | null;
  path: string;
  role: string;
  has_body: number;
}

interface ThreadRow {
  id: string;
  subject: string;
  participants: string;
  last_at: number;
  open_action: string | null;
  urgency: string | null;
  tone: string | null;
  due: string | null;
  gist: string | null;
  refs: string | null;
  answered_at: number | null;
  message_count: number;
  live_count: number;
  from_name: string | null;
  from_address: string | null;
}

interface LinkRow {
  thread_id: string;
  target_kind: string;
  target_id: string;
  tier: number;
  state: string;
  evidence: string;
}

const json = <T>(text: string | null, fallback: T): T => {
  if (text === null) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
};

const fromOf = (name: string | null, address: string | null) =>
  address ? { address, ...(name ? { name } : {}) } : undefined;

const toEnvelope = (row: MessageRow): StoredEnvelope => ({
  id: row.id,
  accountId: row.account_id,
  folderId: row.folder_id,
  uidValidity: row.uid_validity,
  uid: row.uid,
  ...(row.provider_id ? { providerId: row.provider_id } : {}),
  threadId: row.thread_id,
  ...(row.message_id ? { messageId: row.message_id } : {}),
  ...(row.in_reply_to ? { inReplyTo: row.in_reply_to } : {}),
  references: json<string[]>(row.refs, []),
  from: fromOf(row.from_name, row.from_address),
  to: json<MailAddress[]>(row.to_addrs, []),
  cc: json<MailAddress[]>(row.cc_addrs, []),
  subject: row.subject,
  sentAt: row.sent_at,
  ...(row.size !== null ? { size: row.size } : {}),
  intake: row.intake as MailIntake,
  folder: row.path,
  role: row.role as MailFolderRole,
  pickedBy: row.picked_by,
  removedAt: row.removed_at,
  hasBody: row.has_body === 1,
});

const toLink = (row: LinkRow): MailLink => ({
  targetKind: row.target_kind,
  targetId: row.target_id,
  tier: row.tier,
  state: row.state as MailLinkState,
  evidence: json<unknown>(row.evidence, null),
});

/** Tier 1 first, then by kind and id. */
const byTier = (a: MailLink, b: MailLink) =>
  a.tier - b.tier ||
  a.targetKind.localeCompare(b.targetKind) ||
  a.targetId.localeCompare(b.targetId);

const MESSAGE_SELECT = `
  SELECT m.*, f.path, f.role,
         EXISTS (SELECT 1 FROM mail_bodies b WHERE b.message_id = m.id) AS has_body
  FROM mail_messages m JOIN mail_folders f ON f.id = m.folder_id`;

/**
 * Threads the Mail page lists: those with a message intake picked, or a
 * link (a stub whose messages are gone). A suggestion is no link: it keeps
 * nothing.
 */
const THREAD_SELECT = `
  SELECT t.*,
         (SELECT COUNT(*) FROM mail_messages m WHERE m.thread_id = t.id) AS message_count,
         (SELECT COUNT(*) FROM mail_messages m
            WHERE m.thread_id = t.id AND m.removed_at IS NULL) AS live_count,
         (SELECT m.from_name FROM mail_messages m WHERE m.thread_id = t.id
            ORDER BY m.sent_at DESC LIMIT 1) AS from_name,
         (SELECT m.from_address FROM mail_messages m WHERE m.thread_id = t.id
            ORDER BY m.sent_at DESC LIMIT 1) AS from_address
  FROM mail_threads t
  WHERE t.account_id = ?
    AND (EXISTS (SELECT 1 FROM mail_messages m
                   WHERE m.thread_id = t.id AND m.intake = 'picked')
         OR EXISTS (SELECT 1 FROM mail_links l
                   WHERE l.thread_id = t.id AND l.state IN ('auto', 'confirmed')))`;

export interface MailRepository {
  /** The account (one for now), or null before connecting. */
  account(): MailAccountRow | null;
  putAccount(row: MailAccountRow): void;
  setBackfilled(accountId: string, at: number): void;
  /** Gmail: where the next poll reads changes from; null reads everything again. */
  setHistoryId(accountId: string, historyId: string | null): void;

  folders(accountId: string): MailFolderRow[];
  putFolder(row: MailFolderRow): void;
  setFolderState(
    id: string,
    state: Pick<MailFolderRow, 'uidValidity' | 'lastUid' | 'syncedAt'>,
  ): void;
  folderStatus(accountId: string): MailFolderStatus[];
  /** Gmail has no UIDs: the folder's next number for a message stored in it. */
  nextUid(folderId: string): number;

  /** A message by Gmail's id, removed or not. */
  envelopeByProvider(
    accountId: string,
    providerId: string,
  ): StoredEnvelope | null;
  /** Live messages that have Gmail's id: where each is stored. */
  liveByProvider(
    accountId: string,
  ): { id: string; providerId: string; folderId: string }[];
  /**
   * Moves a message to another folder (a label it still has), bringing it
   * back if it was removed; `intake` as given, `pending` deciding it again.
   */
  relocate(
    id: string,
    folderId: string,
    uid: number,
    intake: MailIntake,
    pickedBy: string | null,
  ): void;
  /** The oldest live message's date (epoch ms), null without one. */
  oldestLive(accountId: string): number | null;

  /** UIDs stored for a folder under one UIDVALIDITY, not removed. */
  liveUids(folderId: string, uidValidity: string): number[];
  /**
   * Stores an envelope, or brings back one stored before (a folder watched
   * again): its intake is decided again.
   */
  putEnvelope(envelope: EnvelopeInput): void;
  envelopeAt(
    folderId: string,
    uidValidity: string,
    uid: number,
  ): StoredEnvelope | null;
  /** Envelopes of watched folders since `since` (epoch ms), newest first. */
  envelopes(accountId: string, since: number): StoredEnvelope[];
  /** Messages intake hasn't decided yet. */
  pending(accountId: string): StoredEnvelope[];
  setIntake(id: string, intake: MailIntake, pickedBy: string | null): void;
  /** Picked messages without their body, by folder. */
  missingBodies(accountId: string): StoredEnvelope[];
  putBody(messageId: string, body: BodyInput): void;
  /** Drops these messages' bodies; returns the ids that had one. */
  dropBodies(ids: readonly string[]): string[];
  /**
   * Gone from the server: no body, kept only as a linked thread's stub
   * (`prune`). Returns the ids that had a body.
   */
  markRemoved(ids: readonly string[], at: number): string[];
  /** Every live message of a folder, gone (a changed UIDVALIDITY, unwatched). */
  removeFolderMessages(folderId: string, at: number): string[];
  /**
   * Lets go of what nothing needs: removed messages of threads without a
   * link, skipped envelopes older than `skippedBefore` on threads nothing
   * picked, and threads left with no message and no link.
   */
  prune(accountId: string, skippedBefore: number): void;

  /** Lookups for `findThread` (mail/threading.ts). */
  threadLookups(accountId: string): ThreadLookups;
  createThread(row: {
    id: string;
    accountId: string;
    subject: string;
    subjectKey: string;
    providerId?: string;
    participants: MailAddress[];
    lastAt: number;
  }): void;
  thread(id: string): ThreadCandidate | null;
  touchThread(id: string, lastAt: number, participants: MailAddress[]): void;
  /** Does a message of this thread hold a picked message (Relay tracks it)? */
  isTracked(threadId: string): boolean;
  /** The user's reply answered it (the latest reply kept). */
  setAnswered(threadId: string, at: number): void;

  /** A picked message with its body, as the analyzer reads it; null without one. */
  messageToAnalyse(
    id: string,
  ): { envelope: StoredEnvelope; text: string } | null;
  setRollUp(threadId: string, rollUp: MailRollUp): void;
  /**
   * Keeps the analyzer's references as links: tier 1 `auto`, else
   * `suggested`. A suggestion found again as tier 1 is linked; one the user
   * confirmed or dismissed, and links already made, stay as they are.
   */
  addLinks(threadId: string, links: LinkInput[]): void;
  /** Where message rules put a message (decided once, when analysed). */
  setLevel(
    messageId: string,
    level: 'needs_me' | 'hidden',
    ruleIds: string[],
  ): void;
  /** Whether message rules decided it already. */
  hasLevel(messageId: string): boolean;
  /** Forgets these messages' levels (their bodies went). */
  clearLevels(ids: readonly string[]): void;
  /** The threads these messages are in. */
  threadsOf(ids: readonly string[]): string[];
  /** Live messages message rules sent to Inbox, oldest first. */
  inboxMessages(accountId: string): MailInboxMessage[];

  /** Threads the Mail page lists, newest first. */
  listThreads(accountId: string): MailThreadSummary[];
  threadDetail(id: string): MailThreadDetail | null;
  /** Ids of every message with a body (Disconnect tells the analyzer). */
  bodyIds(): string[];
  /** Everything mail stored, every account. */
  clear(): void;

  /** An issue's (or epic's) threads, linked (auto or confirmed), newest first. */
  issueThreads(accountId: string, key: string): MailThreadSummary[];
  /** One link's state; null when the thread has no such link. */
  linkState(target: MailLinkTarget): MailLinkState | null;
  /** Sets a link's state (the user confirming or dismissing it). */
  setLinkState(target: MailLinkTarget, state: MailLinkState): void;
  /**
   * The user links a thread to an issue (`mail.link`, a draft made from
   * it): confirmed, tier 1, whatever was there.
   */
  linkByHand(target: MailLinkTarget): void;
  /** Forgets a link (undoing one made by hand). */
  removeLink(target: MailLinkTarget): void;
  /** An issue got another key (a draft published, Jira's key): its links follow. */
  renameIssueLinks(from: string, to: string): number;
}

export function createMailRepository(db: Database): MailRepository {
  const selectAccount = db.prepare(
    'SELECT * FROM mail_accounts ORDER BY created_at LIMIT 1',
  );
  const upsertAccount = db.prepare(
    `INSERT INTO mail_accounts (id, provider, host, port, user, created_at,
       backfilled_at, history_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET provider = excluded.provider,
       host = excluded.host, port = excluded.port, user = excluded.user`,
  );
  const updateBackfilled = db.prepare(
    'UPDATE mail_accounts SET backfilled_at = ? WHERE id = ?',
  );
  const updateHistoryId = db.prepare(
    'UPDATE mail_accounts SET history_id = ? WHERE id = ?',
  );
  const selectFolders = db.prepare(
    'SELECT * FROM mail_folders WHERE account_id = ? ORDER BY path',
  );
  const upsertFolder = db.prepare(
    `INSERT INTO mail_folders (id, account_id, path, role, uid_validity, last_uid,
       synced_at, label_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (account_id, path) DO UPDATE SET role = excluded.role,
       uid_validity = excluded.uid_validity, last_uid = excluded.last_uid,
       synced_at = excluded.synced_at, label_id = excluded.label_id`,
  );
  const updateFolderState = db.prepare(
    'UPDATE mail_folders SET uid_validity = ?, last_uid = ?, synced_at = ? WHERE id = ?',
  );
  const bumpUid = db.prepare(
    'UPDATE mail_folders SET last_uid = last_uid + 1 WHERE id = ? RETURNING last_uid',
  );
  const selectByProvider = db.prepare(
    `${MESSAGE_SELECT} WHERE m.account_id = ? AND m.provider_id = ?`,
  );
  const selectLiveByProvider = db.prepare(
    `SELECT id, provider_id, folder_id FROM mail_messages
     WHERE account_id = ? AND provider_id IS NOT NULL AND removed_at IS NULL`,
  );
  const updateRelocate = db.prepare(
    `UPDATE mail_messages SET folder_id = ?, uid = ?, removed_at = NULL,
       intake = ?, picked_by = ? WHERE id = ?`,
  );
  const selectOldestLive = db.prepare(
    `SELECT MIN(sent_at) AS at FROM mail_messages
     WHERE account_id = ? AND removed_at IS NULL`,
  );
  const selectFolderStatus = db.prepare(
    `SELECT f.path, f.role, f.synced_at,
            (SELECT COUNT(*) FROM mail_messages m
               WHERE m.folder_id = f.id AND m.removed_at IS NULL) AS messages
     FROM mail_folders f WHERE f.account_id = ? AND f.role != 'off' ORDER BY f.path`,
  );
  const selectLiveUids = db.prepare(
    `SELECT uid FROM mail_messages
     WHERE folder_id = ? AND uid_validity = ? AND removed_at IS NULL ORDER BY uid`,
  );
  const upsertEnvelope = db.prepare(
    `INSERT INTO mail_messages (id, account_id, folder_id, uid_validity, uid,
       thread_id, message_id, in_reply_to, refs, from_name, from_address,
       to_addrs, cc_addrs, subject, sent_at, size, intake, provider_id,
       picked_by, removed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)
     ON CONFLICT (folder_id, uid_validity, uid) DO UPDATE SET
       removed_at = NULL, intake = excluded.intake, picked_by = NULL`,
  );
  const selectEnvelopeAt = db.prepare(
    `${MESSAGE_SELECT} WHERE m.folder_id = ? AND m.uid_validity = ? AND m.uid = ?`,
  );
  const selectEnvelopes = db.prepare(
    `${MESSAGE_SELECT}
     WHERE m.account_id = ? AND f.role = 'watch' AND m.removed_at IS NULL
       AND m.sent_at >= ?
     ORDER BY m.sent_at DESC`,
  );
  const selectPending = db.prepare(
    `${MESSAGE_SELECT}
     WHERE m.account_id = ? AND m.intake = 'pending' AND m.removed_at IS NULL
     ORDER BY m.sent_at`,
  );
  const updateIntake = db.prepare(
    'UPDATE mail_messages SET intake = ?, picked_by = ? WHERE id = ?',
  );
  const selectMissingBodies = db.prepare(
    `${MESSAGE_SELECT}
     WHERE m.account_id = ? AND m.intake = 'picked' AND m.removed_at IS NULL
       AND f.role = 'watch'
       AND NOT EXISTS (SELECT 1 FROM mail_bodies b WHERE b.message_id = m.id)
     ORDER BY f.path, m.uid`,
  );
  const upsertBody = db.prepare(
    `INSERT INTO mail_bodies (message_id, text, size, attachments, fetched_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (message_id) DO UPDATE SET text = excluded.text,
       size = excluded.size, attachments = excluded.attachments,
       fetched_at = excluded.fetched_at`,
  );
  const deleteBodies = db.prepare(
    `DELETE FROM mail_bodies WHERE message_id IN (SELECT value FROM json_each(?))
     RETURNING message_id`,
  );
  const updateRemoved = db.prepare(
    `UPDATE mail_messages SET removed_at = ?
     WHERE id IN (SELECT value FROM json_each(?)) AND removed_at IS NULL`,
  );
  const selectFolderLive = db.prepare(
    'SELECT id FROM mail_messages WHERE folder_id = ? AND removed_at IS NULL',
  );
  const pruneRemoved = db.prepare(
    `DELETE FROM mail_messages
     WHERE account_id = ? AND removed_at IS NOT NULL
       AND thread_id NOT IN (SELECT thread_id FROM mail_links WHERE state IN ('auto', 'confirmed'))`,
  );
  const pruneSkipped = db.prepare(
    `DELETE FROM mail_messages
     WHERE account_id = ? AND intake = 'skipped' AND sent_at < ?
       AND thread_id NOT IN (SELECT thread_id FROM mail_messages WHERE intake = 'picked')
       AND thread_id NOT IN (SELECT thread_id FROM mail_links WHERE state IN ('auto', 'confirmed'))`,
  );
  const pruneThreads = db.prepare(
    `DELETE FROM mail_threads
     WHERE account_id = ?
       AND id NOT IN (SELECT thread_id FROM mail_messages)
       AND id NOT IN (SELECT thread_id FROM mail_links WHERE state IN ('auto', 'confirmed'))`,
  );
  const pruneFolders = db.prepare(
    `DELETE FROM mail_folders
     WHERE account_id = ? AND role = 'off'
       AND id NOT IN (SELECT folder_id FROM mail_messages)`,
  );
  const threadByProvider = db.prepare(
    'SELECT id FROM mail_threads WHERE account_id = ? AND provider_id = ? LIMIT 1',
  );
  const threadByMessageIds = db.prepare(
    `SELECT thread_id FROM mail_messages
     WHERE account_id = ? AND message_id IN (SELECT value FROM json_each(?)) LIMIT 1`,
  );
  const threadByReplyTo = db.prepare(
    'SELECT thread_id FROM mail_messages WHERE account_id = ? AND in_reply_to = ? LIMIT 1',
  );
  const threadsBySubject = db.prepare(
    'SELECT id, last_at, participants FROM mail_threads WHERE account_id = ? AND subject_key = ?',
  );
  const insertThread = db.prepare(
    `INSERT INTO mail_threads (id, account_id, subject, subject_key, provider_id, participants, last_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const selectThread = db.prepare(
    'SELECT id, last_at, participants FROM mail_threads WHERE id = ?',
  );
  const updateThread = db.prepare(
    'UPDATE mail_threads SET last_at = ?, participants = ? WHERE id = ?',
  );
  const selectTracked = db.prepare(
    `SELECT 1 FROM mail_messages WHERE thread_id = ? AND intake = 'picked' LIMIT 1`,
  );
  const updateAnswered = db.prepare(
    `UPDATE mail_threads SET answered_at = MAX(COALESCE(answered_at, 0), ?) WHERE id = ?`,
  );
  const selectThreads = db.prepare(`${THREAD_SELECT} ORDER BY t.last_at DESC`);
  const selectThreadById = db.prepare(`${THREAD_SELECT} AND t.id = ?`);
  const selectThreadAccount = db.prepare(
    'SELECT account_id FROM mail_threads WHERE id = ?',
  );
  const selectLinks = db.prepare(
    'SELECT * FROM mail_links WHERE thread_id IN (SELECT value FROM json_each(?))',
  );
  const selectMessages = db.prepare(
    `SELECT m.*, f.path, f.role, b.text, b.attachments, a.analysis
     FROM mail_messages m JOIN mail_folders f ON f.id = m.folder_id
     LEFT JOIN mail_bodies b ON b.message_id = m.id
     LEFT JOIN text_analyses a
       ON a.source_kind = 'mail' AND a.source_id = m.id AND b.message_id IS NOT NULL
     WHERE m.thread_id = ? ORDER BY m.sent_at, m.uid`,
  );
  const selectBodyIds = db.prepare('SELECT message_id FROM mail_bodies');
  const selectIssueThreads = db.prepare(
    `${THREAD_SELECT}
       AND t.id IN (SELECT thread_id FROM mail_links
                      WHERE target_kind IN ('issue', 'epic') AND target_id = ?
                        AND state != 'dismissed')
     ORDER BY t.last_at DESC`,
  );
  const selectLinkState = db.prepare(
    `SELECT state FROM mail_links
     WHERE thread_id = ? AND target_kind = ? AND target_id = ?`,
  );
  const updateLinkState = db.prepare(
    `UPDATE mail_links SET state = ?
     WHERE thread_id = ? AND target_kind = ? AND target_id = ?`,
  );
  const insertHandLink = db.prepare(
    `INSERT INTO mail_links (thread_id, target_kind, target_id, tier, state, evidence, created_at)
     VALUES (?, ?, ?, 1, 'confirmed', 'null', ?)
     ON CONFLICT (thread_id, target_kind, target_id) DO UPDATE SET
       state = 'confirmed'`,
  );
  const deleteLink = db.prepare(
    `DELETE FROM mail_links
     WHERE thread_id = ? AND target_kind = ? AND target_id = ?`,
  );
  // A thread already linked under the new key keeps that link.
  const renameLinks = db.prepare(
    `UPDATE OR IGNORE mail_links SET target_id = ?
     WHERE target_kind = 'issue' AND target_id = ?`,
  );
  const selectToAnalyse = db.prepare(
    `SELECT m.*, f.path, f.role, 1 AS has_body, b.text
     FROM mail_messages m JOIN mail_folders f ON f.id = m.folder_id
     JOIN mail_bodies b ON b.message_id = m.id
     WHERE m.id = ? AND m.removed_at IS NULL`,
  );
  const updateRollUp = db.prepare(
    `UPDATE mail_threads SET open_action = ?, urgency = ?, tone = ?, due = ?,
       gist = ?, refs = ? WHERE id = ?`,
  );
  const upsertLink = db.prepare(
    `INSERT INTO mail_links (thread_id, target_kind, target_id, tier, state, evidence, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (thread_id, target_kind, target_id) DO UPDATE SET
       tier = excluded.tier, state = excluded.state, evidence = excluded.evidence
     WHERE mail_links.state = 'suggested' AND excluded.tier < mail_links.tier`,
  );
  const updateLevel = db.prepare(
    'UPDATE mail_messages SET level = ?, level_rules = ? WHERE id = ?',
  );
  const selectLevel = db.prepare(
    'SELECT level FROM mail_messages WHERE id = ? AND level IS NOT NULL',
  );
  const resetLevels = db.prepare(
    `UPDATE mail_messages SET level = NULL, level_rules = NULL
     WHERE id IN (SELECT value FROM json_each(?))`,
  );
  const selectThreadsOf = db.prepare(
    `SELECT DISTINCT thread_id FROM mail_messages
     WHERE id IN (SELECT value FROM json_each(?))`,
  );
  const selectInbox = db.prepare(
    `SELECT id, thread_id, sent_at, from_name, from_address, subject, level_rules
     FROM mail_messages
     WHERE account_id = ? AND level = 'needs_me' AND removed_at IS NULL
     ORDER BY sent_at`,
  );

  const linksOf = (threadIds: string[]) => {
    const byThread = new Map<string, MailLink[]>();
    for (const row of selectLinks.all(
      JSON.stringify(threadIds),
    ) as unknown as LinkRow[]) {
      const list = byThread.get(row.thread_id) ?? [];
      list.push(toLink(row));
      byThread.set(row.thread_id, list);
    }
    for (const list of byThread.values()) list.sort(byTier);
    return byThread;
  };

  const toSummary = (row: ThreadRow, links: MailLink[]): MailThreadSummary => ({
    id: row.id,
    subject: row.subject,
    participants: json<MailAddress[]>(row.participants, []),
    lastAt: row.last_at,
    from: fromOf(row.from_name, row.from_address),
    messageCount: row.message_count,
    removed: row.message_count > 0 && row.live_count === 0,
    links: links.filter((l) => l.state !== 'dismissed'),
    openAction: json<MailOpenAction | null>(row.open_action, null),
    urgency: row.urgency as UrgencyValue | null,
    tone: row.tone as ToneValue | null,
    due: row.due,
    gist: json<string[] | null>(row.gist, null),
    refs: json<Reference[] | null>(row.refs, null),
    answeredAt: row.answered_at,
  });

  const removedIds = (ids: readonly string[], at: number) =>
    transaction(db, () => {
      const list = JSON.stringify(ids);
      updateRemoved.run(at, list);
      return (deleteBodies.all(list) as { message_id: string }[]).map(
        (r) => r.message_id,
      );
    });

  return {
    account() {
      const row = selectAccount.get() as
        | {
            id: string;
            provider: string;
            host: string;
            port: number;
            user: string;
            created_at: number;
            backfilled_at: number | null;
            history_id: string | null;
          }
        | undefined;
      return row
        ? {
            id: row.id,
            provider: row.provider === 'gmail' ? 'gmail' : 'imap',
            host: row.host,
            port: row.port,
            user: row.user,
            createdAt: row.created_at,
            backfilledAt: row.backfilled_at,
            historyId: row.history_id,
          }
        : null;
    },
    putAccount(row) {
      upsertAccount.run(
        row.id,
        row.provider,
        row.host,
        row.port,
        row.user,
        row.createdAt,
        row.backfilledAt,
        row.historyId,
      );
    },
    setBackfilled(accountId, at) {
      updateBackfilled.run(at, accountId);
    },
    setHistoryId(accountId, historyId) {
      updateHistoryId.run(historyId, accountId);
    },

    folders(accountId) {
      return (
        selectFolders.all(accountId) as {
          id: string;
          account_id: string;
          path: string;
          role: string;
          uid_validity: string | null;
          last_uid: number;
          synced_at: number | null;
          label_id: string | null;
        }[]
      ).map((row) => ({
        id: row.id,
        accountId: row.account_id,
        path: row.path,
        role: row.role as MailFolderRole,
        uidValidity: row.uid_validity,
        lastUid: row.last_uid,
        syncedAt: row.synced_at,
        labelId: row.label_id,
      }));
    },
    putFolder(row) {
      upsertFolder.run(
        row.id,
        row.accountId,
        row.path,
        row.role,
        row.uidValidity,
        row.lastUid,
        row.syncedAt,
        row.labelId,
      );
    },
    nextUid(folderId) {
      return (bumpUid.get(folderId) as { last_uid: number }).last_uid;
    },
    envelopeByProvider(accountId, providerId) {
      const row = selectByProvider.get(accountId, providerId) as
        | MessageRow
        | undefined;
      return row ? toEnvelope(row) : null;
    },
    liveByProvider(accountId) {
      return (
        selectLiveByProvider.all(accountId) as {
          id: string;
          provider_id: string;
          folder_id: string;
        }[]
      ).map((r) => ({
        id: r.id,
        providerId: r.provider_id,
        folderId: r.folder_id,
      }));
    },
    relocate(id, folderId, uid, intake, pickedBy) {
      updateRelocate.run(folderId, uid, intake, pickedBy, id);
    },
    oldestLive(accountId) {
      return (
        (selectOldestLive.get(accountId) as { at: number | null } | undefined)
          ?.at ?? null
      );
    },
    setFolderState(id, state) {
      updateFolderState.run(
        state.uidValidity,
        state.lastUid,
        state.syncedAt,
        id,
      );
    },
    folderStatus(accountId) {
      return (
        selectFolderStatus.all(accountId) as {
          path: string;
          role: string;
          synced_at: number | null;
          messages: number;
        }[]
      ).map((row) => ({
        path: row.path,
        role: row.role === 'sent' ? 'sent' : 'watch',
        messages: row.messages,
        lastSyncAt: row.synced_at,
      }));
    },

    liveUids(folderId, uidValidity) {
      return (
        selectLiveUids.all(folderId, uidValidity) as { uid: number }[]
      ).map((r) => r.uid);
    },
    putEnvelope(e) {
      upsertEnvelope.run(
        e.id,
        e.accountId,
        e.folderId,
        e.uidValidity,
        e.uid,
        e.threadId,
        e.messageId ?? null,
        e.inReplyTo ?? null,
        JSON.stringify(e.references),
        e.from?.name ?? null,
        e.from?.address ?? null,
        JSON.stringify(e.to),
        JSON.stringify(e.cc),
        e.subject,
        e.sentAt,
        e.size ?? null,
        e.intake,
        e.providerId ?? null,
      );
    },
    envelopeAt(folderId, uidValidity, uid) {
      const row = selectEnvelopeAt.get(folderId, uidValidity, uid) as
        | MessageRow
        | undefined;
      return row ? toEnvelope(row) : null;
    },
    envelopes(accountId, since) {
      return (
        selectEnvelopes.all(accountId, since) as unknown as MessageRow[]
      ).map(toEnvelope);
    },
    pending(accountId) {
      return (selectPending.all(accountId) as unknown as MessageRow[]).map(
        toEnvelope,
      );
    },
    setIntake(id, intake, pickedBy) {
      updateIntake.run(intake, pickedBy, id);
    },
    missingBodies(accountId) {
      return (
        selectMissingBodies.all(accountId) as unknown as MessageRow[]
      ).map(toEnvelope);
    },
    putBody(messageId, body) {
      upsertBody.run(
        messageId,
        body.text,
        body.size,
        JSON.stringify(body.attachments),
        Date.now(),
      );
    },
    dropBodies(ids) {
      return (
        deleteBodies.all(JSON.stringify(ids)) as { message_id: string }[]
      ).map((r) => r.message_id);
    },
    markRemoved(ids, at) {
      return removedIds(ids, at);
    },
    removeFolderMessages(folderId, at) {
      const ids = (selectFolderLive.all(folderId) as { id: string }[]).map(
        (r) => r.id,
      );
      return removedIds(ids, at);
    },
    prune(accountId, skippedBefore) {
      transaction(db, () => {
        pruneRemoved.run(accountId);
        pruneSkipped.run(accountId, skippedBefore);
        pruneThreads.run(accountId);
        pruneFolders.run(accountId);
      });
    },

    threadLookups(accountId) {
      return {
        byProvider: (providerId) =>
          (
            threadByProvider.get(accountId, providerId) as
              | { id: string }
              | undefined
          )?.id,
        byMessageIds: (ids) =>
          (
            threadByMessageIds.get(accountId, JSON.stringify(ids)) as
              | { thread_id: string }
              | undefined
          )?.thread_id,
        byReplyTo: (id) =>
          (
            threadByReplyTo.get(accountId, id) as
              | { thread_id: string }
              | undefined
          )?.thread_id,
        bySubject: (key) =>
          (
            threadsBySubject.all(accountId, key) as {
              id: string;
              last_at: number;
              participants: string;
            }[]
          ).map((row) => ({
            id: row.id,
            lastAt: row.last_at,
            participants: json<MailAddress[]>(row.participants, []),
          })),
      };
    },
    createThread(row) {
      insertThread.run(
        row.id,
        row.accountId,
        row.subject,
        row.subjectKey,
        row.providerId ?? null,
        JSON.stringify(row.participants),
        row.lastAt,
      );
    },
    thread(id) {
      const row = selectThread.get(id) as
        | { id: string; last_at: number; participants: string }
        | undefined;
      return row
        ? {
            id: row.id,
            lastAt: row.last_at,
            participants: json<MailAddress[]>(row.participants, []),
          }
        : null;
    },
    touchThread(id, lastAt, participants) {
      updateThread.run(lastAt, JSON.stringify(participants), id);
    },
    isTracked(threadId) {
      return selectTracked.get(threadId) !== undefined;
    },
    setAnswered(threadId, at) {
      updateAnswered.run(at, threadId);
    },

    messageToAnalyse(id) {
      const row = selectToAnalyse.get(id) as
        | (MessageRow & { text: string })
        | undefined;
      return row ? { envelope: toEnvelope(row), text: row.text } : null;
    },
    setRollUp(threadId, r) {
      updateRollUp.run(
        r.openAction ? JSON.stringify(r.openAction) : null,
        r.urgency,
        r.tone,
        r.due,
        r.gist ? JSON.stringify(r.gist) : null,
        r.refs ? JSON.stringify(r.refs) : null,
        threadId,
      );
    },
    addLinks(threadId, links) {
      const at = Date.now();
      transaction(db, () => {
        for (const link of links) {
          upsertLink.run(
            threadId,
            link.targetKind,
            link.targetId,
            link.tier,
            link.tier === 1 ? 'auto' : 'suggested',
            JSON.stringify(link.evidence ?? null),
            at,
          );
        }
      });
    },
    setLevel(messageId, level, ruleIds) {
      updateLevel.run(level, JSON.stringify(ruleIds), messageId);
    },
    hasLevel(messageId) {
      return selectLevel.get(messageId) !== undefined;
    },
    clearLevels(ids) {
      if (ids.length > 0) resetLevels.run(JSON.stringify(ids));
    },
    threadsOf(ids) {
      return (
        selectThreadsOf.all(JSON.stringify(ids)) as { thread_id: string }[]
      ).map((r) => r.thread_id);
    },
    inboxMessages(accountId) {
      return (
        selectInbox.all(accountId) as {
          id: string;
          thread_id: string;
          sent_at: number;
          from_name: string | null;
          from_address: string | null;
          subject: string;
          level_rules: string | null;
        }[]
      ).map((row) => ({
        id: row.id,
        threadId: row.thread_id,
        sentAt: row.sent_at,
        from: fromOf(row.from_name, row.from_address),
        subject: row.subject,
        ruleIds: json<string[]>(row.level_rules, []),
      }));
    },

    listThreads(accountId) {
      const rows = selectThreads.all(accountId) as unknown as ThreadRow[];
      const links = linksOf(rows.map((r) => r.id));
      return rows.map((row) => toSummary(row, links.get(row.id) ?? []));
    },
    threadDetail(id) {
      const account = selectThreadAccount.get(id) as
        | { account_id: string }
        | undefined;
      if (!account) return null;
      const row = selectThreadById.get(account.account_id, id) as
        | ThreadRow
        | undefined;
      if (!row) return null;
      const allLinks = linksOf([id]).get(id) ?? [];
      const messages = (
        selectMessages.all(id) as unknown as (MessageRow & {
          text: string | null;
          attachments: string | null;
          analysis: string | null;
        })[]
      ).map((m): MailMessage => ({
        id: m.id,
        threadId: m.thread_id,
        folder: m.path,
        sent: m.role === 'sent',
        from: fromOf(m.from_name, m.from_address),
        to: json<MailAddress[]>(m.to_addrs, []),
        cc: json<MailAddress[]>(m.cc_addrs, []),
        subject: m.subject,
        date: m.sent_at,
        intake: m.intake as MailIntake,
        text: m.removed_at === null ? m.text : null,
        attachments: json<MailAttachment[]>(m.attachments, []),
        removed: m.removed_at !== null,
        analysis:
          m.removed_at === null
            ? json<Analysis | null>(m.analysis, null)
            : null,
      }));
      return { ...toSummary(row, allLinks), messages, allLinks };
    },
    bodyIds() {
      return (selectBodyIds.all() as { message_id: string }[]).map(
        (r) => r.message_id,
      );
    },
    clear() {
      transaction(db, () => {
        db.exec('DELETE FROM mail_bodies');
        db.exec('DELETE FROM mail_links');
        db.exec('DELETE FROM mail_messages');
        db.exec('DELETE FROM mail_threads');
        db.exec('DELETE FROM mail_folders');
        db.exec('DELETE FROM mail_accounts');
      });
    },
    issueThreads(accountId, key) {
      const rows = selectIssueThreads.all(
        accountId,
        key,
      ) as unknown as ThreadRow[];
      const links = linksOf(rows.map((r) => r.id));
      return rows.map((row) => toSummary(row, links.get(row.id) ?? []));
    },
    linkState({ threadId, targetKind, targetId }) {
      const row = selectLinkState.get(threadId, targetKind, targetId) as
        | { state: string }
        | undefined;
      return row ? (row.state as MailLinkState) : null;
    },
    setLinkState({ threadId, targetKind, targetId }, state) {
      updateLinkState.run(state, threadId, targetKind, targetId);
    },
    linkByHand({ threadId, targetKind, targetId }) {
      insertHandLink.run(threadId, targetKind, targetId, Date.now());
    },
    removeLink({ threadId, targetKind, targetId }) {
      deleteLink.run(threadId, targetKind, targetId);
    },
    renameIssueLinks(from, to) {
      return Number(renameLinks.run(to, from).changes);
    },
  };
}
