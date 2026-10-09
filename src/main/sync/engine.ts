import { net, webContents } from 'electron';
import { DATA_IPC, type TopicSyncStatus } from '../../shared/data/sync';
import type { Topic } from '../../shared/data/topics';
import type { SyncStateRepository } from '../db/sync-state';

/** Pulls one topic from Jira into SQLite. Resolves once the write committed. */
export type TopicFetcher = () => Promise<void>;

/** How long a synced topic counts as fresh before a read refreshes it. */
const FRESH_FOR = 2 * 60_000;

function broadcast(channel: string, payload: unknown) {
  for (const contents of webContents.getAllWebContents()) {
    if (!contents.isDestroyed()) contents.send(channel, payload);
  }
}

/** Tells every window which topics changed so their caches re-read SQLite. */
export function broadcastChanged(topics: Topic[]) {
  broadcast(DATA_IPC.changed, topics);
}

/**
 * Refreshes topics from Jira: deduplicated per topic while in flight, skipped
 * while fresh (unless forced) or offline, and reported as sync status.
 */
export class SyncEngine {
  private fetchers = new Map<Topic, TopicFetcher>();
  private inFlight = new Map<Topic, Promise<void>>();
  private statuses = new Map<Topic, TopicSyncStatus>();

  constructor(
    private readonly syncState: SyncStateRepository,
    private readonly isOfflineError: (error: unknown) => boolean,
  ) {
    for (const row of syncState.all()) {
      this.statuses.set(row.topic, {
        topic: row.topic,
        state: row.error ? 'error' : 'idle',
        lastSyncedAt: row.lastSyncedAt,
        error: row.error ?? undefined,
      });
    }
  }

  /** Registers how a topic is fetched. Unregistered topics never refresh. */
  register(topic: Topic, fetcher: TopicFetcher) {
    this.fetchers.set(topic, fetcher);
  }

  topics() {
    return [...this.fetchers.keys()];
  }

  status(): TopicSyncStatus[] {
    return [...this.statuses.values()];
  }

  refresh(topic: Topic, options: { force?: boolean } = {}): Promise<void> {
    const running = this.inFlight.get(topic);
    if (running) return running;
    const fetcher = this.fetchers.get(topic);
    if (!fetcher) return Promise.resolve();

    const { lastSyncedAt } = this.syncState.get(topic);
    if (!options.force && lastSyncedAt && Date.now() - lastSyncedAt < FRESH_FOR)
      return Promise.resolve();
    if (!net.isOnline()) {
      this.setStatus({ topic, state: 'offline', lastSyncedAt });
      return Promise.resolve();
    }

    this.setStatus({ topic, state: 'syncing', lastSyncedAt });
    const run = fetcher()
      .then(() => {
        const at = Date.now();
        this.syncState.markSynced(topic, at);
        this.setStatus({ topic, state: 'idle', lastSyncedAt: at });
        broadcastChanged([topic]);
      })
      .catch((error: unknown) => {
        if (this.isOfflineError(error)) {
          this.setStatus({ topic, state: 'offline', lastSyncedAt });
          return;
        }
        const message =
          error instanceof Error ? error.message : 'Sync with Jira failed.';
        this.syncState.markError(topic, message);
        this.setStatus({ topic, state: 'error', lastSyncedAt, error: message });
      })
      .finally(() => this.inFlight.delete(topic));
    this.inFlight.set(topic, run);
    return run;
  }

  /** Refreshes every registered topic that is stale. */
  refreshAll(options: { force?: boolean } = {}) {
    return Promise.all(
      this.topics().map((topic) => this.refresh(topic, options)),
    );
  }

  /** Forgets every status (on disconnect). */
  reset() {
    for (const topic of this.statuses.keys()) {
      this.setStatus({ topic, state: 'idle', lastSyncedAt: null });
    }
    this.statuses.clear();
  }

  private setStatus(status: TopicSyncStatus) {
    this.statuses.set(status.topic, status);
    broadcast(DATA_IPC.syncStatus, status);
  }
}
