import type { Stores } from './deps';
import type { SyncEngine } from './engine';

/** After a wake, give the network a moment before syncing. */
const WAKE_DELAY = 5_000;
/**
 * How often the background looks for what's due. Not Sync every itself: a
 * timer that long skips whatever synced a little after its last tick, and
 * reaches it an interval late. A minute: what's due syncs that much late
 * at most.
 */
const LOOK_EVERY = 60_000;
/** No input for this long: the user is away (docs/plans/sync-budget.md). */
const AWAY_AFTER = 10 * 60_000;
/** While away, the background looks for what's due this often at most. */
const AWAY_EVERY = 30 * 60_000;
/** While away, how often input is looked for, to catch up when it comes. */
const BACK_CHECK = 5_000;

/** Jira's rate limit, as the schedule follows it. */
interface Pause {
  until(): number | null;
  onChange(listener: () => void): () => void;
}

/**
 * When topics refresh on their own: on (re)connect, once older than "Sync
 * every" (the engine's freshness, so a read or a focus waits as long), when
 * the connection comes back, and for whatever the host calls
 * in (`resumed` after a sleep). Focusing a window reads nothing: the
 * background has read what was due. A rate limit's
 * pause is told to every window (store `jira.pausedUntil`), and what went
 * stale meanwhile refreshes when it ends. With no input for 10 minutes
 * (`idleMs`, the system's), the background looks every 30 minutes instead;
 * the first input after reads what's stale.
 */
export function startSyncSchedule({
  sync,
  stores,
  pause,
  idleMs = () => 0,
}: {
  sync: Pick<SyncEngine, 'refreshAll' | 'signedIn' | 'onOnline'>;
  stores: Stores;
  pause?: Pause;
  /** How long since the user's last input (keyboard, mouse), in ms. */
  idleMs?: () => number;
}) {
  let connected = stores.get('jira.connection').status === 'connected';
  let pausedUntil: number | null = null;
  let resume: ReturnType<typeof setTimeout> | undefined;
  /** The sync a wake waits a moment for (`resumed`). */
  let woke: ReturnType<typeof setTimeout> | undefined;
  const followPause = () => {
    const until = pause?.until() ?? null;
    if (until === pausedUntil) return;
    const over = pausedUntil !== null && until === null;
    pausedUntil = until;
    stores.set('jira.pausedUntil', until);
    clearTimeout(resume);
    if (until !== null)
      resume = setTimeout(followPause, Math.max(0, until - Date.now()) + 100);
    else if (over && connected) void sync.refreshAll();
  };
  const stopFollowing = pause?.onChange(followPause);
  // One kept from before a restart.
  followPause();
  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    const now = (value as { status: string }).status === 'connected';
    // Signed in: failures from before don't hold. What's fresh stays so:
    // disconnecting forgot what it deleted (features/jira-connection.ts).
    if (now && !connected) void sync.signedIn();
    connected = now;
    // Signed out, or in with another client: its pause isn't this one's.
    followPause();
  });

  const refresh = () => {
    if (connected) void sync.refreshAll();
  };
  // Back online: whatever went stale meanwhile (topics read offline are).
  sync.onOnline(refresh);

  // Background refresh of what's older than Settings › Sync every; while
  // the user is away, every 30 minutes at most, and at once on their return.
  let quietUntil = 0;
  let lookedAt = Date.now();
  let backCheck: ReturnType<typeof setInterval> | undefined;
  const watchForReturn = () => {
    backCheck ??= setInterval(() => {
      if (idleMs() >= AWAY_AFTER) return;
      clearInterval(backCheck);
      backCheck = undefined;
      look();
    }, BACK_CHECK);
  };
  const look = () => {
    if (!connected || Date.now() < quietUntil) return;
    const away = idleMs() >= AWAY_AFTER;
    if (away) watchForReturn();
    if (away && Date.now() - lookedAt < AWAY_EVERY) return;
    lookedAt = Date.now();
    void sync.refreshAll();
  };
  const interval = setInterval(look, LOOK_EVERY);

  return {
    /** No more background refreshes (the account closed). */
    stop() {
      clearInterval(interval);
      clearInterval(backCheck);
      clearTimeout(resume);
      clearTimeout(woke);
      stopFollowing?.();
    },
    /** Back from sleep, when Settings says to sync then. */
    resumed() {
      const { syncOnWake, syncEveryMinutes } = stores.get('app.preferences');
      if (syncOnWake) {
        clearTimeout(woke);
        woke = setTimeout(refresh, WAKE_DELAY);
      }
      // Everything is overdue after a sleep: without it, one interval more.
      else quietUntil = Date.now() + syncEveryMinutes * 60_000;
    },
  };
}
