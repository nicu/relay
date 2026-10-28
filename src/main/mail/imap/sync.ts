// Unused since Gmail moved to its API (docs/plans/email.md › Decisions):
// an IMAP MailSource (mail/core.ts) kept for a provider that needs it.
//
// IMAP sync: envelopes first, from each watched folder's UIDVALIDITY and
// last UID (the days back on a first read); intake rules decide which are
// read, and only those get their body. IDLE on INBOX while the app runs,
// every watched folder again every 5 minutes; the Sent folder's envelopes
// only, kept when they answer a tracked thread. A message gone from the
// server loses its body here. One job at a time; a dropped connection
// comes back with a growing pause.

import { randomUUID } from 'node:crypto';
import type { ImapFlow } from 'imapflow';
import type { MailServerFolder, MailStatus } from '../../../shared/mail';
import { transaction, type Database } from '../../db/database';
import type {
  MailAccountRow,
  MailFolderRow,
  MailRepository,
} from '../../db/mail';
import {
  DAY_MS,
  SKIPPED_KEEP_MS,
  type MailCore,
  type MailSource,
} from '../core';
import {
  connectionError,
  createClient,
  fetchBody,
  fetchEnvelopes,
  listFolders,
} from './client';

/** Every watched folder is read again this often (INBOX also on IDLE). */
const POLL_MS = 5 * 60_000;
/** Pauses before reconnecting, growing with each failure in a row. */
const RETRY_MS = [5_000, 15_000, 30_000, 60_000, 120_000, 300_000];
/** A refused password isn't tried again soon: servers lock accounts out. */
const AUTH_RETRY_MS = 15 * 60_000;
const INBOX = 'INBOX';

/** An IMAP account as set up: its row, folders, days back and password. */
export interface ImapSetup {
  account: MailAccountRow;
  folders: string[];
  backfillDays: number;
  password: string;
}

export interface ImapSyncDeps {
  db: Database;
  repo: MailRepository;
  core: MailCore;
  setup: () => ImapSetup | null;
  status: (change: Partial<MailStatus>) => void;
}

const isAuthFailure = (error: unknown) =>
  !!(error as { authenticationFailed?: boolean } | null)?.authenticationFailed;

export class ImapSync implements MailSource {
  private client: ImapFlow | null = null;
  private connecting = false;
  private stopped = true;
  private attempt = 0;
  private retryTimer: NodeJS.Timeout | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private queue: Promise<void> = Promise.resolve();
  /** Folders with a catch-up queued and not yet started. */
  private queued = new Set<string>();

  constructor(private deps: ImapSyncDeps) {}

  start() {
    this.stopped = false;
    void this.connect();
  }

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

  retryNow() {
    if (this.stopped || this.client || this.connecting) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.attempt = 0;
    void this.connect();
  }

  rulesChanged(): Promise<void> {
    const setup = this.deps.setup();
    if (!setup) return Promise.resolve();
    return this.enqueue(async () => {
      if (!this.deps.core.redecide(setup.account, setup.backfillDays)) return;
      const client = this.client;
      if (client) await this.fetchBodies(client, setup.account, false);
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
    const { account } = setup;
    const { repo, core } = this.deps;
    const initial = account.backfilledAt === null;
    const folders = repo
      .folders(account.id)
      .filter((f) => f.role !== 'off' && paths.includes(f.path));
    for (const folder of folders) {
      if (folder.role === 'watch') await this.catchUp(client, setup, folder);
    }
    core.decidePending(account.id);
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
    core.changed();
    // Back on INBOX, which imapflow then idles on.
    const inbox = setup.folders.find((p) => p.toUpperCase() === INBOX);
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
    setup: ImapSetup,
  ): Promise<MailFolderRow[]> {
    const { repo, core } = this.deps;
    const { account } = setup;
    const server = await listFolders(client);
    const byPath = new Map(server.map((f) => [f.path.toUpperCase(), f.path]));
    const watched = new Set(
      setup.folders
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
          labelId: null,
        });
      }
    });
    core.tellDropped(dropped);
    return repo.folders(account.id).filter((f) => f.role !== 'off');
  }

  /**
   * One folder from its last UID (the days back when there is none, or its
   * UIDVALIDITY changed): new envelopes stored, gone ones marked removed.
   * Sent keeps only the replies to a tracked thread.
   */
  private async catchUp(
    client: ImapFlow,
    setup: ImapSetup,
    folder: MailFolderRow,
  ) {
    const { repo, core } = this.deps;
    const { account } = setup;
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
              { since: new Date(Date.now() - setup.backfillDays * DAY_MS) },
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
          const key = {
            id: `${folder.id}:${validity}:${envelope.uid}`,
            uidValidity: validity,
            uid: envelope.uid,
          };
          if (folder.role === 'sent')
            core.storeReply(account, folder, key, envelope);
          else core.storeEnvelope(account, folder, key, envelope);
        }
        repo.setFolderState(folder.id, {
          uidValidity: validity,
          lastUid: Math.max(lastUid, uids.at(-1) ?? 0),
          syncedAt: Date.now(),
        });
      });
      core.tellDropped(dropped);
    } finally {
      lock.release();
    }
  }

  /** The bodies of picked messages not read yet, folder by folder. */
  private async fetchBodies(
    client: ImapFlow,
    account: MailAccountRow,
    initial: boolean,
  ) {
    const { repo, core } = this.deps;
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
      core.bodiesStored(stored, initial);
    }
  }
}
