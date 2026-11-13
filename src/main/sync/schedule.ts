import { topics } from '../../shared/data/topics';
import type { Stores } from './deps';
import type { SyncEngine } from './engine';

/** After a wake, give the network a moment before syncing. */
const WAKE_DELAY = 5_000;

/**
 * When topics refresh on their own: on (re)connect, on the "Sync every"
 * interval, when the connection comes back, and for whatever the host calls
 * in (`refresh` on window focus, `resumed` after a sleep).
 */
export function startSyncSchedule({
  sync,
  stores,
}: {
  sync: Pick<SyncEngine, 'refresh' | 'refreshAll' | 'onOnline'>;
  stores: Stores;
}) {
  let connected = stores.get('jira.connection').status === 'connected';
  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    const now = (value as { status: string }).status === 'connected';
    if (now && !connected) void sync.refreshAll({ force: true });
    connected = now;
  });

  const refresh = () => {
    if (connected) void sync.refreshAll();
  };
  // Back online: whatever went stale meanwhile (topics read offline are).
  sync.onOnline(refresh);

  // Background refresh, every Settings → "Sync every" minutes.
  let every = stores.get('app.preferences').syncEveryMinutes;
  let interval = setInterval(refresh, every * 60_000);
  let chosenField = stores.get('app.preferences').testField;
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const prefs = stores.get('app.preferences');
    if (prefs.syncEveryMinutes !== every) {
      every = prefs.syncEveryMinutes;
      clearInterval(interval);
      interval = setInterval(refresh, every * 60_000);
    }
    // Another field: fetch issues again so they carry it.
    if (prefs.testField !== chosenField) {
      chosenField = prefs.testField;
      if (connected) {
        void sync.refresh(topics.list('assigned'), { force: true });
        void sync.refresh(topics.inbox(), { force: true });
      }
    }
  });

  return {
    refresh,
    /** No more background refreshes (the account closed). */
    stop() {
      clearInterval(interval);
    },
    /** Back from sleep, when Settings says to sync then. */
    resumed() {
      if (stores.get('app.preferences').syncOnWake) {
        setTimeout(refresh, WAKE_DELAY);
      }
    },
  };
}
