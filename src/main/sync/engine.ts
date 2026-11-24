import { isRateLimitError } from 'jira.js';
import type { TopicSyncStatus } from '../../shared/data/sync';
import { redactErrorText } from '../../shared/errors';
import { topics, type Topic } from '../../shared/data/topics';
import type { SyncStateRepository } from '../db/sync-state';
import {
  DEPENDENCIES,
  dependentsOf,
  type Dependency,
  type DependsOnContext,
} from './depends-on';
import { jiraMessage } from '../jira/errors';
import { countRequests, wasRateLimited } from '../jira/requests';
import { formatDuration } from '../../shared/format';

/**
 * Pulls one topic from Jira into SQLite. Resolves once the write committed.
 * `stale()` turns true once the engine was reset (Clear data) after the
 * fetch began: check it after each await and write nothing if so.
 * `forced`: someone asked for it now (⌘R, Refresh Everything, Try again),
 * so a cache of its own doesn't hold either. A fetcher that found it read
 * already (details stored in bulk) resolves with when that was: the topic
 * is no fresher than that. `false`: what it's made of wasn't read (a list
 * the pause held), so it neither synced nor changed. `alongside(part)`
 * refreshes another topic as part of this refresh, forced if it is: never
 * call `refresh` with `forced` for one, which reads it twice.
 */
export type TopicFetcher = (
  stale: () => boolean,
  forced: boolean,
  alongside: (part: Topic) => Promise<void>,
) => Promise<number | false | void>;

/**
 * How long what was read just now stands where Settings › Sync every has
 * no say (a git scan), and the engine's window when nothing gives it one.
 */
export const FRESH_FOR = 2 * 60_000;
/**
 * Family topics (a week's worklogs) stay in the background sweep this long
 * after a read, or until their next sync when that's later.
 */
const KEEP_WARM_FOR = 30 * 60_000;
/** Past Sync every, room for the sweep that syncs them. */
const KEEP_WARM_PAST_DUE = 2 * 60_000;

/** Whether `at` is within the last `ms`: not in a future the clock left. */
export function isWithin(at: number | null | undefined, ms: number) {
  if (!at) return false;
  const age = Date.now() - at;
  return age >= 0 && age < ms;
}

/** Why a topic is being fetched, for the log. */
function reasonOf(
  { force, stale }: { force?: boolean; stale?: boolean },
  lastSyncedAt: number | null,
) {
  if (force) return 'manual refresh';
  if (stale) return 'never read';
  if (!lastSyncedAt) return 'never synced';
  return `${formatDuration((Date.now() - lastSyncedAt) / 1000)} old`;
}

/** What the engine needs from whatever runs it: the app's windows, or a test. */
export interface SyncHost {
  /** Whether a request has a chance: offline, a refresh is skipped. */
  online(): boolean;
  /** Tells every client which topics changed so their caches re-read SQLite. */
  announceChanged(topics: Topic[]): void;
  /** Tells every client how a topic's sync stands. */
  announceStatus(status: TopicSyncStatus): void;
}

/** What the engine is part of: the account's Jira client and read cache. */
export interface SyncAround {
  /** False signed out: nothing is read, and nothing counts as read. */
  ready?(): boolean;
  /** Refresh Everything: nothing kept beside the topics holds. */
  everything?(): void;
  /** Signed in again: failures from before don't hold. */
  signedIn?(): void;
}

/**
 * Refreshes topics from Jira: deduplicated per topic while in flight, skipped
 * while fresh (unless forced), offline or paused by Jira's rate limit, and
 * reported as sync status.
 */
export class SyncEngine {
  private fetchers = new Map<Topic, TopicFetcher>();
  /** Topics fresh for longer than Sync every (the projects' versions). */
  private freshFor = new Map<Topic, number>();
  /** When Refresh Everything last ran: nothing read before it holds. */
  private everythingAt = 0;
  private families = new Map<string, (topic: Topic) => TopicFetcher>();
  /** Families never in the background sweep (`registerFamily`'s `warm`). */
  private cold = new Set<string>();
  private lastRead = new Map<Topic, number>();
  /** What depends on what (`depends-on.ts`), once declared. */
  private dependencies: {
    table: readonly Dependency[];
    context: DependsOnContext;
  } | null = null;
  private listeners = new Set<(topics: Topic[]) => void>();
  private inFlight = new Map<Topic, { run: Promise<void>; forced: boolean }>();
  /**
   * Refreshes asked and forced reads ended, counted in one order (a clock
   * can tie): whether a part was read by hand since the whole was asked.
   */
  private order = 0;
  private forcedEnded = new Map<Topic, number>();
  private statuses = new Map<Topic, TopicSyncStatus>();
  /** Refreshed by hand while Jira's pause held them: forced once it's over. */
  private forcedLater = new Set<Topic>();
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
    /**
     * Until when Jira's rate limit pauses requests (epoch ms); null: not
     * paused. A forced refresh waits too.
     */
    readonly pausedUntil: () => number | null = () => null,
    /** How long a synced topic stays fresh: Settings › Sync every. */
    private readonly freshWindow: () => number = () => FRESH_FOR,
    private readonly around: SyncAround = {},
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

  /**
   * Registers how a topic is fetched. Unregistered topics never refresh.
   * `freshFor`: for one that rarely changes and costs many requests, how
   * long a read of it, or a failed try, holds before it's read again
   * (forced: at once).
   */
  register(
    topic: Topic,
    fetcher: TopicFetcher,
    { freshFor }: { freshFor?: number } = {},
  ) {
    this.fetchers.set(topic, fetcher);
    if (freshFor !== undefined) this.freshFor.set(topic, freshFor);
  }

  /**
   * Registers a family of topics sharing a prefix (`worklogs:` + week). They
   * refresh when read, and stay in the background sweep a while after.
   * `warm: false`: never in it, for many topics of several requests each
   * (issues): one on show is read again as the changes of each sync reach it.
   */
  registerFamily(
    prefix: string,
    fetcherFor: (topic: Topic) => TopicFetcher,
    { warm = true }: { warm?: boolean } = {},
  ) {
    this.families.set(prefix, fetcherFor);
    if (!warm) this.cold.add(prefix);
  }

  /**
   * Whether something cached beside the topics (a menu's choices, a search)
   * and read at `at` still answers: inside `window`, no Refresh Everything
   * since. One topic refreshed by hand leaves the rest cached.
   */
  holds(at: number | null | undefined, window = this.freshWindow()) {
    return !!at && at >= this.everythingAt && isWithin(at, window);
  }

  /** Whether what's stored of the topic is still fresh (kept, not evicted). */
  isFresh(topic: Topic) {
    return isWithin(this.syncState.get(topic).lastSyncedAt, this.freshWindow());
  }

  /** Whether the topic's last try failed too lately to be tried again. */
  failureHolds(topic: Topic) {
    return isWithin(this.syncState.get(topic).failedAt, this.freshWindow());
  }

  /**
   * Whether there's no more to ask of the topic for now: fresh, its failure
   * holding, or dismissed.
   */
  answered(topic: Topic) {
    return (
      this.dismissed.has(topic) ||
      this.isFresh(topic) ||
      this.failureHolds(topic)
    );
  }

  /** Signed in: what failed before may work now; the rest waits its turn. */
  signedIn() {
    this.around.signedIn?.();
    this.syncState.forgetFailures();
    // The store forgot the site's setup as it signed out; the cache has it.
    void this.refresh(topics.settings(), { stale: true });
    return this.refreshAll();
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

  /**
   * Declares what depends on what (`DEPENDENCIES`, one table): a change
   * announces the topics depending on it too, one pass.
   */
  declareDependencies(
    context: DependsOnContext,
    table: readonly Dependency[] = DEPENDENCIES,
  ) {
    this.dependencies = { table, context };
  }

  /** Called after every committed change, with the topics depending on it included. */
  onChanged(listener: (topics: Topic[]) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Announces committed changes to every window and main-side listener. */
  changed(topics: Topic[]) {
    const all = new Set(topics);
    const declared = this.dependencies;
    if (declared) {
      for (const topic of topics) {
        for (const extra of dependentsOf(
          topic,
          declared.context,
          declared.table,
        ))
          all.add(extra);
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

  /**
   * Called when `topic` changes, or anything the table says it depends on
   * (the inbox when My work syncs): the same list `onChanged` hears.
   */
  onTopic(topic: Topic, listener: (topics: Topic[]) => void) {
    return this.onChanged((changed) => {
      if (changed.includes(topic)) listener(changed);
    });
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

  /**
   * Refreshes a topic unless it's fresh. `force` is a manual refresh, and
   * nothing else's (⌘R, Refresh Everything, Try again): it bypasses every
   * cache, the fetcher's own too, and runs after a read already under way.
   * `stale`: it has never read what's asked now (a project that just
   * appeared), so the topic's window doesn't hold, though the fetcher's
   * own caches do. A setting changing is neither: that waits for the window.
   */
  refresh(
    topic: Topic,
    options: { force?: boolean; stale?: boolean } = {},
  ): Promise<void> {
    return this.refreshAsked(topic, options, ++this.order);
  }

  /** `refresh`, knowing when it was asked, however long it then waited. */
  private refreshAsked(
    topic: Topic,
    options: { force?: boolean; stale?: boolean },
    asked: number,
  ): Promise<void> {
    // An issue topic without a key (a read before its issue was known)
    // names nothing Jira has: never asked for.
    if (topic === 'issue:') return Promise.resolve();
    if (options.force) this.dismissed.delete(topic);
    else if (this.dismissed.has(topic)) return Promise.resolve();
    const running = this.inFlight.get(topic);
    if (running) {
      if (!options.force || running.forced) return running.run;
      return running.run.then(() => this.refreshAsked(topic, options, asked));
    }
    const fetcher = this.fetcherOf(topic);
    if (!fetcher) return Promise.resolve();

    const { lastSyncedAt, failedAt } = this.syncState.get(topic);
    if (!options.force && !options.stale) {
      const window = Math.max(
        this.freshFor.get(topic) ?? 0,
        this.freshWindow(),
      );
      // A failed try holds as a sync does, whoever asks: Try again is forced.
      if (
        isWithin(lastSyncedAt, window) ||
        isWithin(failedAt, this.freshWindow())
      )
        return Promise.resolve();
    }
    if (!this.host.online()) {
      // Told once: the background looks every minute.
      if (this.statuses.get(topic)?.state !== 'offline')
        this.setStatus({ topic, state: 'offline', lastSyncedAt });
      return Promise.resolve();
    }
    if (this.pausedUntil()) {
      if (options.force) this.forcedLater.add(topic);
      return Promise.resolve();
    }
    this.forcedLater.delete(topic);
    if (this.around.ready && !this.around.ready()) return Promise.resolve();

    const before = this.statuses.get(topic);
    // Rate limited: not read and not failed. It stays stale, to be read
    // once the pause is over; a failure it had before stays.
    const held = () =>
      this.setStatus(
        before?.state === 'error'
          ? before
          : { topic, state: 'idle', lastSyncedAt },
      );
    this.setStatus({ topic, state: 'syncing', lastSyncedAt });
    const generation = this.generation;
    const stale = () => generation !== this.generation;
    // The log says why, so a fetch inside the window stands out.
    const why = reasonOf(options, lastSyncedAt);
    // Read by hand since this was asked (⌘R asks a page's topics at once,
    // and a quick one is over first): that's this refresh's read of it.
    const alongside = (part: Topic) =>
      options.force && (this.forcedEnded.get(part) ?? 0) > asked
        ? this.settled(part)
        : this.refresh(part, { force: !!options.force });
    const run = countRequests(
      topic,
      async () => {
        const readAt = await fetcher(stale, !!options.force, alongside);
        return { readAt, limited: wasRateLimited() };
      },
      why,
    )
      .then(({ readAt, limited }) => {
        if (stale()) return;
        if (readAt === false) {
          held();
          return;
        }
        // It swallowed the limit: what it did store shows, but isn't a sync.
        if (limited) {
          if (options.force) this.forcedLater.add(topic);
          held();
          this.changed([topic]);
          return;
        }
        const at = readAt || Date.now();
        this.syncState.markSynced(topic, at);
        this.setStatus({ topic, state: 'idle', lastSyncedAt: at });
        this.changed([topic]);
      })
      .catch((error: unknown) => {
        if (stale()) return;
        if (this.isOfflineError(error)) {
          // With the network up Jira is out of reach: that holds as a
          // failure does, though it's no error to show or log.
          if (this.host.online()) this.syncState.markHeld(topic, Date.now());
          this.setStatus({ topic, state: 'offline', lastSyncedAt });
          return;
        }
        if (isRateLimitError(error)) {
          if (options.force) this.forcedLater.add(topic);
          held();
          return;
        }
        // Jira's own words (the title bar's list shows them), not the request.
        const message = jiraMessage(error) || 'Sync with Jira failed.';
        this.syncState.markError(topic, message, Date.now());
        this.setStatus({ topic, state: 'error', lastSyncedAt, error: message });
      })
      .finally(() => {
        // Failed too: Try again is what reads it again.
        if (options.force && !stale())
          this.forcedEnded.set(topic, ++this.order);
        if (this.inFlight.get(topic)?.run === run) this.inFlight.delete(topic);
      });
    this.inFlight.set(topic, { run, forced: !!options.force });
    return run;
  }

  /**
   * Reads `topic` past its window while `unread()`: it has never read what
   * just appeared. After a read under way, which began without it.
   */
  refreshUnread(topic: Topic, unread: () => boolean): Promise<void> {
    if (!unread()) return Promise.resolve();
    const running = this.inFlight.get(topic);
    if (!running) return this.refresh(topic, { stale: true });
    return running.run.then(() =>
      unread() ? this.refresh(topic, { stale: true }) : undefined,
    );
  }

  /** Resolves once the topic's fetch in flight, if any, has settled. */
  settled(topic: Topic): Promise<void> {
    return this.inFlight.get(topic)?.run ?? Promise.resolve();
  }

  /**
   * Refreshes the fixed topics and recently read family topics, if stale
   * (a cold family's only by hand). Forced is Refresh Everything: nothing
   * kept beside the topics holds after it either.
   */
  refreshAll(options: { force?: boolean } = {}) {
    if (options.force) {
      this.everythingAt = Date.now();
      this.around.everything?.();
    } else if (!this.pausedUntil()) {
      const later = [...this.forcedLater];
      this.forcedLater.clear();
      for (const topic of later) void this.refresh(topic, { force: true });
    }
    const warmFor = Math.max(
      KEEP_WARM_FOR,
      this.freshWindow() + KEEP_WARM_PAST_DUE,
    );
    const warm = [...this.lastRead]
      .filter(([, at]) => Date.now() - at < warmFor)
      .map(([topic]) => topic)
      .filter(
        (topic) =>
          options.force ||
          ![...this.cold].some((prefix) => topic.startsWith(prefix)),
      );
    return Promise.all(
      [...this.topics(), ...warm].map((topic) => this.refresh(topic, options)),
    );
  }

  /**
   * A read of `topic` made outside its fetcher (Fetch Everything's bulk
   * details) failed: recorded as its own refresh's failure would be, so
   * the title bar's list shows it with Try again. Neither offline nor a
   * rate limit is a failure.
   */
  recordFailure(topic: Topic, error: unknown) {
    if (isRateLimitError(error)) return;
    if (this.isOfflineError(error)) {
      if (this.host.online()) this.syncState.markHeld(topic, Date.now());
      return;
    }
    const { lastSyncedAt } = this.syncState.get(topic);
    const message = jiraMessage(error) || 'Sync with Jira failed.';
    this.syncState.markError(topic, message, Date.now());
    this.setStatus({ topic, state: 'error', lastSyncedAt, error: message });
  }

  /** Such a read succeeded: a failure recorded for `topic` goes. */
  recordSuccess(topic: Topic) {
    if (this.statuses.get(topic)?.state !== 'error') return;
    const at = Date.now();
    this.syncState.markSynced(topic, at);
    this.setStatus({ topic, state: 'idle', lastSyncedAt: at });
  }

  /** Throws the topic's failure while it holds. */
  throwHeldFailure(topic: Topic) {
    if (!this.failureHolds(topic)) return;
    throw new Error(
      this.syncState.get(topic).error ?? 'Jira couldn’t be reached.',
    );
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
    this.forcedLater.clear();
    this.forcedEnded.clear();
  }

  private setStatus(given: TopicSyncStatus) {
    // Kept, sent to every window and read by MCP: no secret in Jira's words.
    const status = given.error
      ? { ...given, error: redactErrorText(given.error) }
      : given;
    this.statuses.set(status.topic, status);
    this.host.announceStatus(status);
  }
}
