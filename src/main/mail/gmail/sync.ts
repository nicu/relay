// Gmail sync (docs/plans/email.md › Sync), a MailSource over Gmail's API:
// labels as folders (the watched ones, and SENT for the user's replies),
// Gmail's thread ids as threads. The first read lists each watched label's
// messages of the days back; after that, the mailbox's history from the
// stored `historyId` (a poll with no changes is one small request). A
// history Google no longer has (404), or a change of watched labels, lists
// the labels again. Envelopes from `format=metadata`; bodies only for what
// intake picked. A message deleted, or under no watched label any more, is
// removed (a linked thread keeps its stub). One read at a time, on the
// Poller's times.

import type {
  MailServerFolder,
  MailSettings,
  MailStatus,
} from '../../../shared/mail';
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
  type MailEnvelope,
  type MailSource,
} from '../core';
import { Poller } from '../poll';
import {
  GmailError,
  type GmailApi,
  type GmailLabel,
  type GmailMessage,
  type GmailMessageRef,
} from './api';
import {
  bodyOf,
  envelopeOf,
  historyChanges,
  labelFolders,
  labelNamed,
  SENT,
  type MessageChange,
} from './messages';
import type { DevLog } from '../../core/dev-log';
import { GoogleSignInExpired } from './oauth';

/** Gmail's rows have no UIDVALIDITY: one constant keeps the column's meaning. */
export const GMAIL_VALIDITY = 'gmail';
/** Messages fetched at once (metadata, bodies): well inside Gmail's quota. */
const PARALLEL = 5;
/** The analyzer hears of stored bodies this many at a time. */
const BODY_BATCH = 20;
/**
 * Envelopes stored this many at a time, so a read cut short (a rate limit,
 * the network) keeps what it fetched and the next one goes on from there.
 */
const ENVELOPE_BATCH = 50;

/** The account as set up: its row and settings. */
export interface GmailSetup {
  account: MailAccountRow;
  settings: MailSettings;
}

export interface GmailSyncDeps {
  db: Database;
  repo: MailRepository;
  core: MailCore;
  setup: () => GmailSetup | null;
  /** The API with the signed-in session; null without a sign-in. */
  api: () => GmailApi | null;
  status: (change: Partial<MailStatus>) => void;
  /** Whether a Relay window has focus (the poll's interval). */
  focused: () => boolean;
  /** Google refused the sign-in: nothing more is read until signed in again. */
  expired: () => void;
  /** Tests: the poller's timers. */
  poller?: Partial<ConstructorParameters<typeof Poller>[0]>;
  /** The Logs page (development builds). */
  log?: DevLog;
}

class Stopped extends Error {}

/** Each item through `run`, at most `limit` at a time; results in order. */
async function inParallel<T, R>(
  items: T[],
  limit: number,
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const at = next++;
      results[at] = await run(items[at]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}

const isNotFound = (error: unknown) =>
  error instanceof GmailError && error.status === 404;

/** Why a read failed, in words for Settings; never a token. */
export function gmailErrorText(error: unknown): string {
  if (error instanceof GoogleSignInExpired) return error.message;
  if (error instanceof GmailError) {
    if (error.status === 0) return error.message;
    if (error.rateLimited) {
      return 'Gmail’s per-minute limit was reached. Carrying on in a minute.';
    }
    if (error.status === 403) {
      return `Gmail refused: ${error.message}`;
    }
    return `Gmail failed: ${error.message}`;
  }
  return error instanceof Error && error.message
    ? `Gmail failed: ${error.message.slice(0, 200)}`
    : 'Gmail failed.';
}

export class GmailSync implements MailSource {
  private poller: Poller;
  private queue: Promise<void> = Promise.resolve();
  private stopped = true;
  /** Gmail's labels, read once a session and whenever watching changes. */
  private labels: GmailLabel[] | null = null;
  private watching = '';

  constructor(private deps: GmailSyncDeps) {
    this.poller = new Poller({
      run: () => this.enqueue(() => this.read()),
      focused: deps.focused,
      ...deps.poller,
    });
  }

  start() {
    if (!this.deps.setup()) return;
    this.stopped = false;
    this.poller.start();
  }

  async stop() {
    this.stopped = true;
    this.poller.stop();
    // Waits for the read running, so nothing writes after a Disconnect.
    await this.queue;
    this.labels = null;
    this.deps.status({ connected: false, syncing: false });
  }

  syncNow(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    return this.poller.pollNow();
  }

  retryNow() {
    if (!this.stopped) void this.poller.pollNow();
  }

  /** A window came to the front or went: the poll's interval follows. */
  focusChanged() {
    this.poller.focusChanged();
  }

  rulesChanged(): Promise<void> {
    return this.enqueue(async () => {
      const setup = this.deps.setup();
      if (!setup) return;
      if (!this.deps.core.redecide(setup.account, setup.settings.backfillDays))
        return;
      const api = this.deps.api();
      if (api && !this.stopped) {
        await this.fetchBodies(api, setup.account, false).catch(
          (error: unknown) => this.failed(error),
        );
      }
    });
  }

  async serverFolders(): Promise<MailServerFolder[]> {
    const api = this.deps.api();
    if (!api) return [];
    try {
      this.labels = await api.labels();
    } catch (error) {
      if (error instanceof GoogleSignInExpired) this.expire();
      return [];
    }
    return labelFolders(this.labels);
  }

  /** Jobs run one at a time; a failed one has reported already. */
  private enqueue(job: () => Promise<void>): Promise<void> {
    const run = this.queue.then(job).catch((error: unknown) => {
      if (!(error instanceof Stopped)) console.warn('[mail] job failed', error);
    });
    this.queue = run;
    return run;
  }

  private guard() {
    if (this.stopped) throw new Stopped();
  }

  private expire() {
    this.stopped = true;
    this.poller.stop();
    this.deps.expired();
  }

  private failed(error: unknown) {
    if (error instanceof Stopped) return;
    this.deps.log?.warn('mail.sync', 'Read failed', {
      error,
      ...(error instanceof GmailError
        ? { status: error.status, reason: error.reason }
        : {}),
    });
    if (error instanceof GoogleSignInExpired) {
      this.expire();
      return;
    }
    console.warn(
      '[mail] Gmail read failed:',
      error instanceof GmailError
        ? `${error.status} ${error.reason ?? ''}`.trim()
        : 'error',
    );
    this.poller.failed(
      error instanceof GmailError ? error.retryAfterMs : undefined,
    );
    this.deps.status({
      connected: !(error instanceof GmailError && error.status === 0),
      syncing: false,
      error: gmailErrorText(error),
    });
  }

  /** One poll: what changed, intake, bodies, the status. */
  private async read() {
    const setup = this.deps.setup();
    const api = this.deps.api();
    if (this.stopped || !setup || !api) return;
    this.deps.status({ syncing: true });
    try {
      await this.readChanges(api, setup);
      this.poller.succeeded();
      this.deps.status({
        connected: true,
        error: undefined,
        lastSyncAt: Date.now(),
      });
    } catch (error) {
      this.failed(error);
    } finally {
      this.deps.status({ syncing: false });
    }
  }

  private async readChanges(api: GmailApi, setup: GmailSetup) {
    const { repo, core } = this.deps;
    const { account, settings } = setup;
    const watching = JSON.stringify(settings.labels);
    let relabelled = false;
    if (!this.labels || watching !== this.watching) {
      this.labels = await api.labels();
      this.guard();
      relabelled = this.discover(account, settings, this.labels);
      this.watching = watching;
    }
    const initial = account.backfilledAt === null;
    if (account.historyId === null || relabelled) {
      await this.fullRead(api, setup);
    } else {
      try {
        await this.historyRead(api, setup, account.historyId);
      } catch (error) {
        // A history id too old for Google: list the labels again.
        if (!isNotFound(error)) throw error;
        await this.fullRead(api, setup);
      }
    }
    await this.fetchBodies(api, account, initial);
    const now = Date.now();
    if (initial) repo.setBackfilled(account.id, now);
    repo.prune(account.id, now - SKIPPED_KEEP_MS);
    for (const folder of repo.folders(account.id)) {
      if (folder.role === 'off') continue;
      repo.setFolderState(folder.id, {
        uidValidity: GMAIL_VALIDITY,
        lastUid: folder.lastUid,
        syncedAt: now,
      });
    }
    this.deps.status({ folders: repo.folderStatus(account.id) });
    core.changed();
  }

  /**
   * Gmail's labels against the settings: watched ones `watch`, SENT
   * `sent`, the rest `off`. A folder no longer watched keeps its messages
   * until the read that follows lists the labels again (then they're
   * removed, or moved to another watched label they're under). True when a
   * watched label came or went: that read is due.
   */
  private discover(
    account: MailAccountRow,
    settings: MailSettings,
    labels: GmailLabel[],
  ): boolean {
    const { repo } = this.deps;
    const watched = new Set(
      settings.labels
        .map((name) => labelNamed(labels, name)?.id)
        .filter((id): id is string => !!id),
    );
    const roleOf = (id: string | undefined) =>
      id && watched.has(id) ? 'watch' : id === SENT ? 'sent' : 'off';
    const pathOf = (label: GmailLabel) =>
      label.type === 'user' ? label.name : label.id;
    const stored = repo.folders(account.id);
    let changed = false;
    transaction(this.deps.db, () => {
      const known = new Set<string>();
      for (const folder of stored) {
        const label =
          labels.find((l) => l.id === folder.labelId) ??
          labels.find((l) => pathOf(l) === folder.path);
        if (label) known.add(label.id);
        const role = roleOf(label?.id);
        if (role === folder.role && (label?.id ?? null) === folder.labelId)
          continue;
        if ((role === 'watch') !== (folder.role === 'watch')) changed = true;
        repo.putFolder({ ...folder, role, labelId: label?.id ?? null });
      }
      for (const label of labels) {
        const role = roleOf(label.id);
        if (role === 'off' || known.has(label.id)) continue;
        if (role === 'watch') changed = true;
        repo.putFolder({
          id: `${account.id}:${label.id}`,
          accountId: account.id,
          path: pathOf(label),
          role,
          uidValidity: GMAIL_VALIDITY,
          lastUid: 0,
          syncedAt: null,
          labelId: label.id,
        });
      }
    });
    return changed;
  }

  /** The watched folders in the settings' order, and the Sent one. */
  private roles(account: MailAccountRow, settings: MailSettings) {
    const folders = this.deps.repo.folders(account.id);
    const byLabel = new Map(
      folders.filter((f) => f.labelId).map((f) => [f.labelId, f]),
    );
    const watch = settings.labels
      .map((name) => labelNamed(this.labels ?? [], name)?.id)
      .map((id) => (id ? byLabel.get(id) : undefined))
      .filter(
        (f, at, list): f is MailFolderRow =>
          !!f && f.role === 'watch' && list.indexOf(f) === at,
      );
    const sent = folders.find((f) => f.role === 'sent' && f.labelId === SENT);
    return { watch, sent };
  }

  /** Every page of a label's messages since `after` (epoch seconds). */
  private async listLabel(
    api: GmailApi,
    labelId: string,
    after: number,
  ): Promise<GmailMessageRef[]> {
    const found: GmailMessageRef[] = [];
    let pageToken: string | undefined;
    do {
      this.guard();
      const page = await api.listMessages({
        labelId,
        q: `after:${after}`,
        ...(pageToken ? { pageToken } : {}),
      });
      found.push(...(page.messages ?? []));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return found;
  }

  /**
   * The watched labels listed again (the first read, a new label, a lost
   * history): from the days back, or the oldest message kept if older.
   * What's listed is stored or brought back; what isn't, removed.
   */
  private async fullRead(api: GmailApi, setup: GmailSetup) {
    const { repo, core } = this.deps;
    const { account, settings } = setup;
    // Taken first: changes made while listing come with the next poll.
    const { historyId } = await api.profile();
    const { watch, sent } = this.roles(account, settings);
    const oldest = repo.oldestLive(account.id);
    const since = Math.min(
      Date.now() - settings.backfillDays * DAY_MS,
      oldest !== null ? oldest - DAY_MS : Infinity,
    );
    const after = Math.floor(since / 1000);

    const placed = new Map<string, MailFolderRow>();
    for (const folder of watch) {
      for (const ref of await this.listLabel(api, folder.labelId ?? '', after))
        if (!placed.has(ref.id)) placed.set(ref.id, folder);
    }
    const replies = sent
      ? (await this.listLabel(api, SENT, after)).filter(
          (ref) => !placed.has(ref.id),
        )
      : [];
    this.guard();

    // Kept: what's under a watched label, and replies still in Sent.
    this.deps.log?.info('mail.sync', 'Full read listed', {
      since: new Date(since).toISOString(),
      watched: placed.size,
      replies: replies.length,
    });
    const inSent = new Set(replies.map((r) => r.id));
    const gone = repo
      .liveByProvider(account.id)
      .filter(
        (m) =>
          !placed.has(m.providerId) &&
          !(inSent.has(m.providerId) && m.folderId === sent?.id),
      )
      .map((m) => m.id);
    core.tellDropped(repo.markRemoved(gone, Date.now()));

    await this.placeAll(api, account, [...placed]);
    core.decidePending(account.id);
    if (sent) await this.placeReplies(api, account, sent, replies);
    repo.setHistoryId(account.id, historyId);
  }

  /** The changes since `startHistoryId`, page by page, then applied. */
  private async historyRead(
    api: GmailApi,
    setup: GmailSetup,
    startHistoryId: string,
  ) {
    const { repo, core } = this.deps;
    const { account, settings } = setup;
    let changes = new Map<string, MessageChange>();
    let latest = startHistoryId;
    let pageToken: string | undefined;
    do {
      this.guard();
      const page = await api.history({
        startHistoryId,
        ...(pageToken ? { pageToken } : {}),
      });
      changes = historyChanges(page.history ?? [], changes);
      latest = page.historyId || latest;
      pageToken = page.nextPageToken;
    } while (pageToken);
    this.deps.log?.debug('mail.sync', 'History read', {
      from: startHistoryId,
      to: latest,
      changes: changes.size,
    });
    if (changes.size === 0) {
      repo.setHistoryId(account.id, latest);
      return;
    }

    const { watch, sent } = this.roles(account, settings);
    const gone: string[] = [];
    const placed: [string, MailFolderRow][] = [];
    const replies: GmailMessageRef[] = [];
    for (const change of changes.values()) {
      this.guard();
      // No record said where it is now: ask (gone counts as deleted).
      const labelIds: string[] = change.deleted
        ? []
        : (change.labelIds ??
          (await this.fetch(api, change.id, 'minimal'))?.labelIds ??
          []);
      const stored = repo.envelopeByProvider(account.id, change.id);
      const live = stored && stored.removedAt === null ? stored : null;
      const target = watch.find(
        (f) => f.labelId && labelIds.includes(f.labelId),
      );
      if (target) placed.push([change.id, target]);
      // Read as mail before, under no watched label now: gone, even if Sent.
      else if (live && live.role === 'watch') gone.push(live.id);
      else if (sent && labelIds.includes(SENT))
        replies.push({ id: change.id, threadId: change.threadId });
      else if (live) gone.push(live.id);
    }
    core.tellDropped(repo.markRemoved(gone, Date.now()));
    await this.placeAll(api, account, placed);
    core.decidePending(account.id);
    if (sent) await this.placeReplies(api, account, sent, replies);
    repo.setHistoryId(account.id, latest);
  }

  /** A message by id; null when Gmail no longer has it. */
  private async fetch(
    api: GmailApi,
    id: string,
    format: 'metadata' | 'full' | 'minimal',
  ): Promise<GmailMessage | null> {
    try {
      return await api.message(id, format);
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  /**
   * Watched messages where they belong: already there, moved from another
   * label (still decided as before), brought back if removed (decided
   * again), else fetched as envelopes and stored in their threads.
   */
  private async placeAll(
    api: GmailApi,
    account: MailAccountRow,
    placed: [string, MailFolderRow][],
  ) {
    const { repo, core } = this.deps;
    const missing: [string, MailFolderRow][] = [];
    transaction(this.deps.db, () => {
      for (const [id, folder] of placed) {
        const existing = repo.envelopeByProvider(account.id, id);
        if (!existing) {
          missing.push([id, folder]);
          continue;
        }
        if (existing.removedAt === null && existing.folderId === folder.id)
          continue;
        const moved =
          existing.removedAt === null && existing.role === 'watch'
            ? { intake: existing.intake, pickedBy: existing.pickedBy }
            : { intake: 'pending' as const, pickedBy: null };
        repo.relocate(
          existing.id,
          folder.id,
          repo.nextUid(folder.id),
          moved.intake,
          moved.pickedBy,
        );
      }
    });
    if (missing.length)
      this.deps.log?.info('mail.sync', 'Fetching envelopes', {
        count: missing.length,
      });
    for (let at = 0; at < missing.length; at += ENVELOPE_BATCH) {
      const batch = missing.slice(at, at + ENVELOPE_BATCH);
      const envelopes = await this.envelopes(
        api,
        batch.map(([id]) => id),
      );
      transaction(this.deps.db, () => {
        batch.forEach(([id, folder], index) => {
          const envelope = envelopes[index];
          if (!envelope) return;
          core.storeEnvelope(
            account,
            folder,
            this.key(account, folder, id),
            envelope,
          );
        });
      });
      this.deps.log?.debug('mail.sync', 'Envelopes stored', {
        done: Math.min(at + ENVELOPE_BATCH, missing.length),
        of: missing.length,
      });
    }
  }

  /**
   * Sent messages kept only when they answer a thread Relay tracks: those
   * whose Gmail thread isn't one are never fetched.
   */
  private async placeReplies(
    api: GmailApi,
    account: MailAccountRow,
    sent: MailFolderRow,
    replies: GmailMessageRef[],
  ) {
    const { repo, core } = this.deps;
    const lookups = repo.threadLookups(account.id);
    const wanted = replies.filter((ref) => {
      const existing = repo.envelopeByProvider(account.id, ref.id);
      if (existing && existing.removedAt === null) return false;
      const thread = lookups.byProvider(ref.threadId);
      return !!thread && repo.isTracked(thread);
    });
    const envelopes = await this.envelopes(
      api,
      wanted.map((ref) => ref.id),
    );
    transaction(this.deps.db, () => {
      wanted.forEach((ref, at) => {
        const envelope = envelopes[at];
        if (!envelope) return;
        const existing = repo.envelopeByProvider(account.id, ref.id);
        if (existing) {
          // A reply removed before, back in Sent.
          repo.relocate(
            existing.id,
            sent.id,
            repo.nextUid(sent.id),
            'skipped',
            null,
          );
          return;
        }
        core.storeReply(
          account,
          sent,
          this.key(account, sent, ref.id),
          envelope,
        );
      });
    });
  }

  private key(account: MailAccountRow, folder: MailFolderRow, id: string) {
    return {
      id: `${account.id}:${id}`,
      uidValidity: GMAIL_VALIDITY,
      uid: this.deps.repo.nextUid(folder.id),
      providerId: id,
    };
  }

  /** Envelopes by id, a few at a time; null for one Gmail no longer has. */
  private envelopes(
    api: GmailApi,
    ids: string[],
  ): Promise<(MailEnvelope | null)[]> {
    return inParallel(ids, PARALLEL, async (id) => {
      this.guard();
      const message = await this.fetch(api, id, 'metadata');
      return message ? envelopeOf(message) : null;
    });
  }

  /** The bodies of picked messages not read yet; one gone is removed. */
  private async fetchBodies(
    api: GmailApi,
    account: MailAccountRow,
    initial: boolean,
  ) {
    const { repo, core } = this.deps;
    const missing = repo
      .missingBodies(account.id)
      .filter((envelope) => envelope.providerId);
    if (missing.length)
      this.deps.log?.info('mail.sync', 'Fetching bodies', {
        count: missing.length,
        initial,
      });
    for (let at = 0; at < missing.length; at += BODY_BATCH) {
      const batch = missing.slice(at, at + BODY_BATCH);
      const messages = await inParallel(batch, PARALLEL, (envelope) => {
        this.guard();
        return this.fetch(api, envelope.providerId ?? '', 'full');
      });
      const stored: string[] = [];
      const gone: string[] = [];
      for (const [index, envelope] of batch.entries()) {
        const message = messages[index];
        if (!message) {
          gone.push(envelope.id);
          continue;
        }
        repo.putBody(envelope.id, await bodyOf(message));
        stored.push(envelope.id);
      }
      core.tellDropped(repo.markRemoved(gone, Date.now()));
      core.bodiesStored(stored, initial);
    }
  }
}
