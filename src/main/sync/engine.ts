import type { TopicSyncStatus } from '../../shared/data/sync';
import type { Topic } from '../../shared/data/topics';
import type { SyncStateRepository } from '../db/sync-state';
import { jiraMessage } from '../jira/errors';
import { countRequests } from '../jira/requests';

/**
 * Pulls one topic from Jira into SQLite. Resolves once the write committed.
 * `stale()` turns true once the engine was reset (Clear data) after the
 * fetch began: check it after each await and write nothing if so.
 */
export type TopicFetcher = (stale: () => boolean) => Promise<void>;

/** How long a synced topic counts as fresh before a read refreshes it. */
export const FRESH_FOR = 2 * 60_000;
/** Family topics (a week's worklogs) stay in the background sweep this long after a read. */
const KEEP_WARM_FOR = 30 * 60_000;

/** What the engine needs from whatever runs it: the app's windows, or a test. */
export interface SyncHost {
  /** Whether a request has a chance: offline, a refresh is skipped. */
  online(): boolean;
  /** Tells every client which topics changed so their caches re-read SQLite. */
  announceChanged(topics: Topic[]): void;
  /** Tells every client how a topic's sync stands. */
  announceStatus(status: TopicSyncStatus): void;
}

/**
 * Refreshes topics from Jira: deduplicated per topic while in flight, skipped
 * while fresh (unless forced) or offline, and reported as sync status.
 */
export class SyncEngine {
  private fetchers = new Map<Topic, TopicFetcher>();
  private families = new Map<string, (topic: Topic) => TopicFetcher>();
  private lastRead = new Map<Topic, number>();
  private relations: ((topic: Topic) => Topic[])[] = [];
  private listeners = new Set<(topics: Topic[]) => void>();
  private inFlight = new Map<Topic, Promise<void>>();
  private statuses = new Map<Topic, TopicSyncStatus>();
  /** Dismissed failures: read again only when forced (Try again, ⌘R). */
  private dismissed = new Set<Topic>();
  /** Bumped by `reset`; fetches begun under an older one are discarded. */
  private generation = 0;
  private onlineListeners = new Set<() => void>();
  /** Nested `changed` calls (a listener announcing more) are timed once. */
  private changing = 0;
  private timed?: (ms: number) => void;

  constructor(
    private readonly syncState: SyncStateRepository,
    private readonly isOfflineError: (error: unknown) => boolean,
    private readonly host: SyncHost,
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

  /**
   * Registers a family of topics sharing a prefix (`worklogs:` + week). They
   * refresh when read, never in the background sweep.
   */
  registerFamily(prefix: string, fetcherFor: (topic: Topic) => TopicFetcher) {
    this.families.set(prefix, fetcherFor);
  }

  private fetcherOf(topic: Topic) {
    const fixed = this.fetchers.get(topic);
    if (fixed) return fixed;
    for (const [prefix, fetcherFor] of this.families) {
      if (topic.startsWith(prefix)) return fetcherFor(topic);
    }
    return undefined;
  }

  topics() {
    return [...this.fetchers.keys()];
  }

  status(): TopicSyncStatus[] {
    return [...this.statuses.values()];
  }

  /** Topics computed from others: when `topic` changes, so do these. */
  relate(related: (topic: Topic) => Topic[]) {
    this.relations.push(related);
  }

  /** Called after every committed change, with the related topics included. */
  onChanged(listener: (topics: Topic[]) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Announces committed changes to every window and main-side listener. */
  changed(topics: Topic[]) {
    const all = new Set(topics);
    for (const topic of topics) {
      for (const related of this.relations) {
        for (const extra of related(topic)) all.add(extra);
      }
    }
    const list = [...all];
    this.host.announceChanged(list);
    const at = this.changing === 0 ? performance.now() : 0;
    this.changing++;
    try {
      for (const listener of this.listeners) listener(list);
    } finally {
      this.changing--;
      if (this.changing === 0) this.timed?.(performance.now() - at);
    }
  }

  /**
   * Hears how long main-side listeners took per change, those they set off
   * included (the load log, features/load-log.ts).
   */
  timeListeners(report: (ms: number) => void) {
    this.timed = report;
  }

  /** Called when the connection comes back (`wentOnline`). */
  onOnline(listener: () => void) {
    this.onlineListeners.add(listener);
    return () => {
      this.onlineListeners.delete(listener);
    };
  }

  /** The connection came back (a window's `online` event, `app.wentOnline`). */
  wentOnline() {
    for (const listener of this.onlineListeners) listener();
  }

  /** Notes that a window read this topic, then refreshes it if stale. */
  read(topic: Topic) {
    if (!this.fetchers.has(topic)) this.lastRead.set(topic, Date.now());
    return this.refresh(topic);
  }

  refresh(topic: Topic, options: { force?: boolean } = {}): Promise<void> {
    // An issue topic without a key (a read before its issue was known)
    // names nothing Jira has: never asked for.
    if (topic === 'issue:') return Promise.resolve();
    if (options.force) this.dismissed.delete(topic);
    else if (this.dismissed.has(topic)) return Promise.resolve();
    const running = this.inFlight.get(topic);
    if (running) return running;
    const fetcher = this.fetcherOf(topic);
    if (!fetcher) return Promise.resolve();

    const { lastSyncedAt } = this.syncState.get(topic);
    if (!options.force && lastSyncedAt && Date.now() - lastSyncedAt < FRESH_FOR)
      return Promise.resolve();
    if (!this.host.online()) {
      this.setStatus({ topic, state: 'offline', lastSyncedAt });
      return Promise.resolve();
    }

    this.setStatus({ topic, state: 'syncing', lastSyncedAt });
    const generation = this.generation;
    const stale = () => generation !== this.generation;
    const run = countRequests(topic, () => fetcher(stale))
      .then(() => {
        if (stale()) return;
        const at = Date.now();
        this.syncState.markSynced(topic, at);
        this.setStatus({ topic, state: 'idle', lastSyncedAt: at });
        this.changed([topic]);
      })
      .catch((error: unknown) => {
        if (stale()) return;
        if (this.isOfflineError(error)) {
          this.setStatus({ topic, state: 'offline', lastSyncedAt });
          return;
        }
        // Jira's own words (the title bar's list shows them), not the request.
        const message = jiraMessage(error) || 'Sync with Jira failed.';
        this.syncState.markError(topic, message);
        this.setStatus({ topic, state: 'error', lastSyncedAt, error: message });
      })
      .finally(() => {
        if (this.inFlight.get(topic) === run) this.inFlight.delete(topic);
      });
    this.inFlight.set(topic, run);
    return run;
  }

  /** Resolves once the topic's fetch in flight, if any, has settled. */
  settled(topic: Topic): Promise<void> {
    return this.inFlight.get(topic) ?? Promise.resolve();
  }

  /** Refreshes the fixed topics and recently read family topics, if stale. */
  refreshAll(options: { force?: boolean } = {}) {
    const warm = [...this.lastRead]
      .filter(([, at]) => Date.now() - at < KEEP_WARM_FOR)
      .map(([topic]) => topic);
    return Promise.all(
      [...this.topics(), ...warm].map((topic) => this.refresh(topic, options)),
    );
  }

  /**
   * A read of `topic` made outside its fetcher (Fetch Everything's bulk
   * details) failed: recorded as its own refresh's failure would be, so
   * the title bar's list shows it with Try again. Offline isn't a failure.
   */
  recordFailure(topic: Topic, error: unknown) {
    if (this.isOfflineError(error)) return;
    const { lastSyncedAt } = this.syncState.get(topic);
    const message = jiraMessage(error) || 'Sync with Jira failed.';
    this.syncState.markError(topic, message);
    this.setStatus({ topic, state: 'error', lastSyncedAt, error: message });
  }

  /** Such a read succeeded: a failure recorded for `topic` goes. */
  recordSuccess(topic: Topic) {
    if (this.statuses.get(topic)?.state !== 'error') return;
    const at = Date.now();
    this.syncState.markSynced(topic, at);
    this.setStatus({ topic, state: 'idle', lastSyncedAt: at });
  }

  /** Topics whose last sync failed. */
  failed(): Topic[] {
    return [...this.statuses.values()]
      .filter((status) => status.state === 'error')
      .map((status) => status.topic);
  }

  /**
   * Forgets a topic's failure (one that can't succeed: an issue Jira no
   * longer shows) and stops reading it, in the background sweep or when a
   * window shows it, until a forced refresh or the next start.
   */
  dismiss(topic: Topic) {
    const status = this.statuses.get(topic);
    if (status?.state !== 'error') return;
    this.dismissed.add(topic);
    this.lastRead.delete(topic);
    this.syncState.clearError(topic);
    this.setStatus({ topic, state: 'idle', lastSyncedAt: status.lastSyncedAt });
  }

  /**
   * Forgets every status (on sign-out, Clear data). Fetches still in
   * flight are dropped: their results are discarded, and the next refresh
   * fetches anew instead of joining them.
   */
  reset() {
    this.generation++;
    this.inFlight.clear();
    for (const topic of this.statuses.keys()) {
      this.setStatus({ topic, state: 'idle', lastSyncedAt: null });
    }
    this.statuses.clear();
    this.lastRead.clear();
    this.dismissed.clear();
  }

  private setStatus(status: TopicSyncStatus) {
    this.statuses.set(status.topic, status);
    this.host.announceStatus(status);
  }
}
