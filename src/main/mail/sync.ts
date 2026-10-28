// Mail sync (docs/plans/email.md › Sync): envelopes first, from each
// watched folder's UIDVALIDITY and last UID (the days back on a first read);
// intake rules decide which are read, and only those get their body. IDLE
// on INBOX while the app runs, every watched folder again every 5 minutes;
// the Sent folder's envelopes only, kept when they answer a tracked thread.
// A message gone from the server loses its body here. One job at a time;
// a dropped connection comes back with a growing pause.

import { randomUUID } from 'node:crypto';
import type { ImapFlow } from 'imapflow';
import type {
  MailServerFolder,
  MailSettings,
  MailStatus,
} from '../../shared/mail';
import type { Rule } from '../../shared/rules/model';
import { transaction, type Database } from '../db/database';
import type { MailAccountRow, MailFolderRow, MailRepository } from '../db/mail';
import { envelopeFacts } from '../rules/facts';
import { intakeOf } from '../rules/intake';
import {
  connectionError,
  createClient,
  fetchBody,
  fetchEnvelopes,
  listFolders,
  type FetchedEnvelope,
} from './imap';
import {
  findThread,
  mergePeople,
  subjectKey,
  threadSubject,
} from './threading';

const DAY_MS = 24 * 60 * 60_000;
/** Every watched folder is read again this often (INBOX also on IDLE). */
const POLL_MS = 5 * 60_000;
/** Pauses before reconnecting, growing with each failure in a row. */
const RETRY_MS = [5_000, 15_000, 30_000, 60_000, 120_000, 300_000];
/** A refused password isn't tried again soon: servers lock accounts out. */
const AUTH_RETRY_MS = 15 * 60_000;
/** Skipped envelopes of threads nothing picked are let go after this. */
const SKIPPED_KEEP_MS = 90 * DAY_MS;
const INBOX = 'INBOX';

/** Told to the analyzer with each body stored (features/mail.ts › MailService). */
export interface MailStoredInfo {
  /**
   * Read on the first connect, from the days back: like a first Jira sync,
   * it never proposes or notifies.
   */
  initial: boolean;
}

/** The account as set up: its row, settings and app password. */
export interface MailSetup {
  account: MailAccountRow;
  settings: MailSettings;
  password: string;
}

export interface MailSyncDeps {
  db: Database;
  repo: MailRepository;
  setup: () => MailSetup | null;
  /** The intake rules that run, in list order (rules/intake.ts › intakeRules). */
  rules: () => Rule[];
  status: (change: Partial<MailStatus>) => void;
  /** Mail's tables changed: the `mail` topic. */
  changed: () => void;
  /** A picked message's body was stored. */
  stored: (messageId: string, info: MailStoredInfo) => void;
  /** These messages lost their body: what was made from them goes too. */
  dropped: (messageIds: string[]) => void;
}

const isAuthFailure = (error: unknown) =>
  !!(error as { authenticationFailed?: boolean } | null)?.authenticationFailed;

/** The account's own addresses: not a shared person when threading. */
const ownAddresses = (account: MailAccountRow) =>
  new Set(account.user.includes('@') ? [account.user.toLowerCase()] : []);

const peopleOf = (e: FetchedEnvelope) => [
  ...(e.from ? [e.from] : []),
  ...e.to,
  ...e.cc,
];

export class MailSync {
  private client: ImapFlow | null = null;
  private connecting = false;
  private stopped = true;
  private attempt = 0;
  private retryTimer: NodeJS.Timeout | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private queue: Promise<void> = Promise.resolve();
  /** Folders with a catch-up queued and not yet started. */
  private queued = new Set<string>();
  /** The intake rules last decided with (their JSON). */
  private decidedWith = '';

  constructor(private deps: MailSyncDeps) {
    this.decidedWith = JSON.stringify(deps.rules());
  }

  /** Starts reading the account set up; does nothing without one. */
  start() {
    this.stopped = false;
    void this.connect();
  }

  /** Logs out and stops every timer; nothing more is read until `start`. */
  async stop() {
    this.stopped = true;
    this.clearTimers();
    const client = this.client;
    this.client = null;
    if (client) await client.logout().catch(() => client.close());
    // Waits for the job running, so nothing writes after a Disconnect.
    await this.queue;
    this.deps.status({ connected: false, syncing: false });
  }

  async restart() {
    await this.stop();
    this.attempt = 0;
    this.start();
  }

  /** Reads every watched folder now; connects first when it isn't. */
  syncNow(): Promise<void> {
    if (!this.client) {
      this.retryNow();
      return Promise.resolve();
    }
    return this.enqueue(() => this.syncAll());
  }

  /** The server's folders, over the open connection; none while it's closed. */
  async serverFolders(): Promise<MailServerFolder[]> {
    let folders: MailServerFolder[] = [];
    await this.enqueue(async () => {
      if (this.client) folders = await listFolders(this.client);
    });
    return folders;
  }

  /** The network may be back: reconnect now rather than after the pause. */
  retryNow() {
    if (this.stopped || this.client || this.connecting) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.attempt = 0;
    void this.connect();
  }

  /**
   * Rules changed: intake decides every stored envelope again. Newly
   * picked ones within the days back get their body; ones no longer
   * picked lose it (a linked thread keeps the envelope as its stub).
   */
  rulesChanged(): Promise<void> {
    const rules = this.deps.rules();
    const key = JSON.stringify(rules);
    if (key === this.decidedWith) return Promise.resolve();
    this.decidedWith = key;
    return this.enqueue(async () => {
      const setup = this.deps.setup();
      if (!setup) return;
      const { account, settings } = setup;
      const { repo } = this.deps;
      const window = Date.now() - settings.backfillDays * DAY_MS;
      const dropped: string[] = [];
      transaction(this.deps.db, () => {
        for (const envelope of repo.envelopes(account.id, 0)) {
          const decision = intakeOf(rules, envelopeFacts(envelope));
          if (decision.picked) {
            if (envelope.intake === 'picked' || envelope.sentAt >= window) {
              repo.setIntake(envelope.id, 'picked', decision.ruleId ?? null);
            }
          } else if (envelope.intake !== 'skipped') {
            repo.setIntake(envelope.id, 'skipped', null);
            dropped.push(...repo.dropBodies([envelope.id]));
          }
        }
        repo.prune(account.id, Date.now() - SKIPPED_KEEP_MS);
      });
      this.tellDropped(dropped);
      this.deps.changed();
      const client = this.client;
      if (client) await this.fetchBodies(client, account, false);
    });
  }

  private clearTimers() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.retryTimer = null;
    this.pollTimer = null;
  }

  /** Jobs run one at a time; a failed one reports and lets the next run. */
  private enqueue(job: () => Promise<void>): Promise<void> {
    const run = this.queue.then(job).catch((error: unknown) => {
      this.failed(error);
    });
    this.queue = run;
    return run;
  }

  private failed(error: unknown) {
    const setup = this.deps.setup();
    console.warn(
      '[mail] sync failed:',
      (error as { code?: string } | null)?.code ?? 'error',
    );
    this.deps.status({
      syncing: false,
      error: setup
        ? connectionError(error, setup.account)
        : 'The mail server failed.',
    });
    // A connection a command broke is closed, and comes back (`closed`).
    if (this.client && !this.client.usable) this.client.close();
  }

  private async connect() {
    if (this.stopped || this.client || this.connecting) return;
    const setup = this.deps.setup();
    if (!setup) return;
    this.connecting = true;
    const client = createClient(setup.account, setup.password);
    client.on('error', (error: unknown) => {
      console.warn(
        '[mail] connection error:',
        (error as { code?: string } | null)?.code ?? 'error',
      );
    });
    client.on('close', () => this.closed(client));
    // IDLE on INBOX: new mail, or mail gone.
    client.on('exists', (event: { path: string }) =>
      this.catchUpLater(event.path),
    );
    client.on('expunge', (event: { path: string }) =>
      this.catchUpLater(event.path),
    );
    try {
      await client.connect();
    } catch (error) {
      this.connecting = false;
      client.close();
      this.deps.status({
        connected: false,
        syncing: false,
        error: connectionError(error, setup.account),
      });
      this.retryLater(isAuthFailure(error));
      return;
    }
    this.connecting = false;
    if (this.stopped) {
      await client.logout().catch(() => client.close());
      return;
    }
    this.client = client;
    this.attempt = 0;
    this.deps.status({ connected: true, error: undefined });
    this.pollTimer = setInterval(
      () => void this.enqueue(() => this.syncAll()),
      POLL_MS,
    );
    this.pollTimer.unref();
    await this.enqueue(() => this.syncAll());
  }

  private closed(client: ImapFlow) {
    if (this.client !== client) return;
    this.client = null;
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    this.deps.status({ connected: false, syncing: false });
    if (!this.stopped) this.retryLater(false);
  }

  private retryLater(auth: boolean) {
    if (this.stopped || this.retryTimer) return;
    const delay = auth
      ? AUTH_RETRY_MS
      : RETRY_MS[Math.min(this.attempt, RETRY_MS.length - 1)];
    this.attempt++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.connect();
    }, delay);
    this.retryTimer.unref();
  }

  private catchUpLater(path: string) {
    if (this.queued.has(path)) return;
    this.queued.add(path);
    void this.enqueue(async () => {
      this.queued.delete(path);
      await this.syncFolders([path]);
    });
  }

  /** Every watched folder and Sent: envelopes, intake, bodies. */
  private async syncAll() {
    const client = this.client;
    const setup = this.deps.setup();
    if (!client || !setup) return;
    this.deps.status({ syncing: true });
    try {
      const folders = await this.discover(client, setup);
      await this.syncFolders(
        folders.map((f) => f.path),
        true,
      );
    } finally {
      this.deps.status({ syncing: false });
    }
  }

  /** These folders (watched or Sent), then intake and bodies, then IDLE again. */
  private async syncFolders(paths: string[], all = false) {
    const client = this.client;
    const setup = this.deps.setup();
    if (!client || !setup) return;
    const { account, settings } = setup;
    const { repo } = this.deps;
    const initial = account.backfilledAt === null;
    const folders = repo
      .folders(account.id)
      .filter((f) => f.role !== 'off' && paths.includes(f.path));
    for (const folder of folders) {
      if (folder.role === 'watch') await this.catchUp(client, setup, folder);
    }
    this.decidePending(account.id);
    for (const folder of folders) {
      if (folder.role === 'sent') await this.catchUp(client, setup, folder);
    }
    await this.fetchBodies(client, account, initial);
    const now = Date.now();
    if (all && initial) repo.setBackfilled(account.id, now);
    repo.prune(account.id, now - SKIPPED_KEEP_MS);
    this.deps.status({
      folders: repo.folderStatus(account.id),
      ...(all ? { lastSyncAt: now, error: undefined } : {}),
    });
    this.deps.changed();
    // Back on INBOX, which imapflow then idles on.
    const inbox = settings.folders.find((p) => p.toUpperCase() === INBOX);
    const open = client.mailbox ? client.mailbox.path : null;
    if (inbox && client.usable && open !== INBOX) {
      await client.mailboxOpen(INBOX, { readOnly: true });
    }
  }

  /**
   * The server's folders against the settings: watched ones `watch`, the
   * `\Sent` one `sent`, the rest `off`. A folder no longer watched loses
   * its messages here (stubs of linked threads stay) and is read from the
   * days back if watched again.
   */
  private async discover(
    client: ImapFlow,
    setup: MailSetup,
  ): Promise<MailFolderRow[]> {
    const { repo } = this.deps;
    const { account, settings } = setup;
    const server = await listFolders(client);
    const byPath = new Map(server.map((f) => [f.path.toUpperCase(), f.path]));
    const watched = new Set(
      settings.folders
        .map((p) => byPath.get(p.toUpperCase()))
        .filter((p): p is string => !!p),
    );
    const sent = server.find((f) => f.specialUse === '\\Sent')?.path;
    const roleOf = (path: string) =>
      watched.has(path) ? 'watch' : path === sent ? 'sent' : 'off';
    const stored = repo.folders(account.id);
    const dropped: string[] = [];
    transaction(this.deps.db, () => {
      for (const folder of stored) {
        const role = roleOf(folder.path);
        if (role === folder.role) continue;
        if (folder.role !== 'off') {
          dropped.push(...repo.removeFolderMessages(folder.id, Date.now()));
        }
        repo.putFolder({ ...folder, role, lastUid: 0 });
      }
      const known = new Set(stored.map((f) => f.path));
      for (const path of [...watched, ...(sent ? [sent] : [])]) {
        if (known.has(path)) continue;
        known.add(path);
        repo.putFolder({
          id: randomUUID(),
          accountId: account.id,
          path,
          role: roleOf(path),
          uidValidity: null,
          lastUid: 0,
          syncedAt: null,
        });
      }
    });
    this.tellDropped(dropped);
    return repo.folders(account.id).filter((f) => f.role !== 'off');
  }

  /**
   * One folder from its last UID (the days back when there is none, or its
   * UIDVALIDITY changed): new envelopes stored, gone ones marked removed.
   * Sent keeps only the replies to a tracked thread.
   */
  private async catchUp(
    client: ImapFlow,
    setup: MailSetup,
    folder: MailFolderRow,
  ) {
    const { repo } = this.deps;
    const { account, settings } = setup;
    const lock = await client.getMailboxLock(folder.path, { readOnly: true });
    try {
      const box = client.mailbox;
      if (!box) return;
      const validity = String(box.uidValidity);
      let lastUid = folder.lastUid;
      const dropped: string[] = [];
      if (folder.uidValidity !== null && folder.uidValidity !== validity) {
        // The folder's UIDs mean other messages now: read it again.
        dropped.push(...repo.removeFolderMessages(folder.id, Date.now()));
        lastUid = 0;
      }
      const found =
        lastUid === 0
          ? await client.search(
              { since: new Date(Date.now() - settings.backfillDays * DAY_MS) },
              { uid: true },
            )
          : box.uidNext > lastUid + 1
            ? await client.search({ uid: `${lastUid + 1}:*` }, { uid: true })
            : [];
      // `n:*` always answers the newest message, even below n.
      const uids = (found || [])
        .filter((uid) => uid > lastUid)
        .sort((a, b) => a - b);

      // Gone from the server since: deleted, or moved out of the folder.
      const live = repo.liveUids(folder.id, validity);
      if (live.length > 0) {
        const present = new Set(
          (await client.search({ uid: `${live[0]}:*` }, { uid: true })) || [],
        );
        const gone = live
          .filter((uid) => !present.has(uid))
          .map((uid) => repo.envelopeAt(folder.id, validity, uid)?.id)
          .filter((id): id is string => !!id);
        if (gone.length > 0)
          dropped.push(...repo.markRemoved(gone, Date.now()));
      }

      const envelopes =
        uids.length > 0 ? await fetchEnvelopes(client, uids) : [];
      transaction(this.deps.db, () => {
        for (const envelope of envelopes) {
          if (folder.role === 'sent')
            this.storeReply(account, folder, validity, envelope);
          else this.storeEnvelope(account, folder, validity, envelope);
        }
        repo.setFolderState(folder.id, {
          uidValidity: validity,
          lastUid: Math.max(lastUid, uids.at(-1) ?? 0),
          syncedAt: Date.now(),
        });
      });
      this.tellDropped(dropped);
    } finally {
      lock.release();
    }
  }

  /** A watched folder's envelope, in its thread, waiting for intake. */
  private storeEnvelope(
    account: MailAccountRow,
    folder: MailFolderRow,
    validity: string,
    envelope: FetchedEnvelope,
  ) {
    const { repo } = this.deps;
    const existing = repo.envelopeAt(folder.id, validity, envelope.uid);
    if (existing && existing.removedAt === null) return;
    const people = peopleOf(envelope);
    const found =
      existing?.threadId ??
      findThread(
        {
          ...(envelope.threadId ? { providerId: envelope.threadId } : {}),
          ...(envelope.messageId ? { messageId: envelope.messageId } : {}),
          ...(envelope.inReplyTo ? { inReplyTo: envelope.inReplyTo } : {}),
          references: envelope.references,
          subject: envelope.subject,
          date: envelope.date,
          people,
        },
        repo.threadLookups(account.id),
        ownAddresses(account),
      );
    const thread = found ? repo.thread(found) : null;
    let threadId: string;
    if (thread) {
      threadId = thread.id;
      repo.touchThread(
        thread.id,
        Math.max(thread.lastAt, envelope.date),
        mergePeople(thread.participants, people),
      );
    } else {
      threadId = randomUUID();
      repo.createThread({
        id: threadId,
        accountId: account.id,
        subject: threadSubject(envelope.subject),
        subjectKey: subjectKey(envelope.subject),
        ...(envelope.threadId ? { providerId: envelope.threadId } : {}),
        participants: mergePeople([], people),
        lastAt: envelope.date,
      });
    }
    repo.putEnvelope({
      ...this.envelopeRow(account, folder, validity, envelope, threadId),
      intake: 'pending',
    });
  }

  /**
   * A Sent envelope: kept only when it answers a thread Relay tracks (one
   * with a picked message), which it marks answered.
   */
  private storeReply(
    account: MailAccountRow,
    folder: MailFolderRow,
    validity: string,
    envelope: FetchedEnvelope,
  ) {
    const { repo } = this.deps;
    const related = [
      ...(envelope.inReplyTo ? [envelope.inReplyTo] : []),
      ...envelope.references,
    ];
    if (related.length === 0) return;
    const threadId = repo.threadLookups(account.id).byMessageIds(related);
    if (!threadId || !repo.isTracked(threadId)) return;
    const thread = repo.thread(threadId);
    if (thread) {
      repo.touchThread(
        threadId,
        Math.max(thread.lastAt, envelope.date),
        thread.participants,
      );
    }
    repo.putEnvelope({
      ...this.envelopeRow(account, folder, validity, envelope, threadId),
      intake: 'skipped',
    });
    repo.setAnswered(threadId, envelope.date);
  }

  private envelopeRow(
    account: MailAccountRow,
    folder: MailFolderRow,
    validity: string,
    envelope: FetchedEnvelope,
    threadId: string,
  ) {
    return {
      id: `${folder.id}:${validity}:${envelope.uid}`,
      accountId: account.id,
      folderId: folder.id,
      uidValidity: validity,
      uid: envelope.uid,
      threadId,
      ...(envelope.messageId ? { messageId: envelope.messageId } : {}),
      ...(envelope.inReplyTo ? { inReplyTo: envelope.inReplyTo } : {}),
      references: envelope.references,
      ...(envelope.from ? { from: envelope.from } : {}),
      to: envelope.to,
      cc: envelope.cc,
      subject: envelope.subject,
      sentAt: envelope.date,
      ...(envelope.size !== undefined ? { size: envelope.size } : {}),
    };
  }

  /** Intake rules over the envelopes not decided yet. */
  private decidePending(accountId: string) {
    const { repo } = this.deps;
    const rules = this.deps.rules();
    this.decidedWith = JSON.stringify(rules);
    transaction(this.deps.db, () => {
      for (const envelope of repo.pending(accountId)) {
        const decision = intakeOf(rules, envelopeFacts(envelope));
        repo.setIntake(
          envelope.id,
          decision.picked ? 'picked' : 'skipped',
          decision.ruleId ?? null,
        );
      }
    });
  }

  /** The bodies of picked messages not read yet, folder by folder. */
  private async fetchBodies(
    client: ImapFlow,
    account: MailAccountRow,
    initial: boolean,
  ) {
    const { repo } = this.deps;
    const missing = repo.missingBodies(account.id);
    const byFolder = new Map<string, typeof missing>();
    for (const envelope of missing) {
      const list = byFolder.get(envelope.folder) ?? [];
      list.push(envelope);
      byFolder.set(envelope.folder, list);
    }
    for (const [path, envelopes] of byFolder) {
      const stored: string[] = [];
      const lock = await client.getMailboxLock(path, { readOnly: true });
      try {
        const validity = client.mailbox
          ? String(client.mailbox.uidValidity)
          : '';
        for (const envelope of envelopes) {
          // Its UIDs changed since: the next catch-up reads it again.
          if (envelope.uidValidity !== validity) continue;
          const body = await fetchBody(client, envelope.uid);
          if (!body) continue;
          repo.putBody(envelope.id, body);
          stored.push(envelope.id);
        }
      } finally {
        lock.release();
      }
      if (stored.length === 0) continue;
      this.deps.changed();
      for (const id of stored) {
        try {
          this.deps.stored(id, { initial });
        } catch (error) {
          console.warn('[mail] a stored-message hook failed', error);
        }
      }
    }
  }

  private tellDropped(ids: string[]) {
    if (ids.length === 0) return;
    try {
      this.deps.dropped(ids);
    } catch (error) {
      console.warn('[mail] a dropped-message hook failed', error);
    }
  }
}
