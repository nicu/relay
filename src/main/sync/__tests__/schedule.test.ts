// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { startSyncSchedule } from '../schedule';
import { fakeStores } from './issue-data-harness';

const connected = { status: 'connected' } as never;
const signedOut = { status: 'start' } as never;

function setup(connection = connected, idle = { ms: 0 }) {
  const stores = fakeStores({ 'jira.connection': connection });
  let wentOnline = () => undefined as void;
  const sync = {
    refresh: vi.fn(async () => undefined),
    refreshAll: vi.fn(async () => [] as void[]),
    signedIn: vi.fn(async () => [] as void[]),
    onOnline: (listener: () => void) => {
      wentOnline = listener;
      return () => undefined;
    },
  };
  const schedule = startSyncSchedule({ sync, stores, idleMs: () => idle.ms });
  return { stores, sync, schedule, idle, online: () => wentOnline() };
}

const prefs = (change: Partial<typeof DEFAULT_PREFERENCES>) => ({
  ...DEFAULT_PREFERENCES,
  ...change,
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('the sync schedule', () => {
  it('syncs on connecting, not on staying connected', () => {
    const { stores, sync } = setup(signedOut);
    stores.set('jira.connection', connected);
    stores.set('jira.connection', connected);
    expect(sync.signedIn).toHaveBeenCalledTimes(1);
  });

  it('looks for what’s due each minute while connected, not signed out', () => {
    const { stores, sync } = setup();
    vi.advanceTimersByTime(59_999);
    expect(sync.refreshAll).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(sync.refreshAll).toHaveBeenCalledWith();

    stores.set('jira.connection', signedOut);
    vi.advanceTimersByTime(60_000);
    expect(sync.refreshAll).toHaveBeenCalledTimes(1);
  });

  it('looks every 30 minutes while the user is away', () => {
    const { sync } = setup(connected, { ms: 11 * 60_000 });
    vi.advanceTimersByTime(29 * 60_000);
    expect(sync.refreshAll).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(sync.refreshAll).toHaveBeenCalledTimes(1);
  });

  it('reads what’s stale on the first input after being away', () => {
    const { sync, idle } = setup(connected, { ms: 11 * 60_000 });
    vi.advanceTimersByTime(5 * 60_000);
    expect(sync.refreshAll).not.toHaveBeenCalled();
    idle.ms = 0;
    vi.advanceTimersByTime(5_000);
    expect(sync.refreshAll).toHaveBeenCalledTimes(1);
  });

  it('refreshes when the connection comes back', () => {
    const { sync, online } = setup();
    online();
    expect(sync.refreshAll).toHaveBeenCalledTimes(1);
  });

  it('waits a moment after a wake, when Settings says to sync', () => {
    const { stores, sync, schedule } = setup();
    schedule.resumed();
    expect(sync.refreshAll).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5_000);
    expect(sync.refreshAll).toHaveBeenCalledTimes(1);

    stores.set('app.preferences', prefs({ syncOnWake: false }));
    schedule.resumed();
    vi.advanceTimersByTime(60_000);
    expect(sync.refreshAll).toHaveBeenCalledTimes(1);
  });

  it('syncs nothing for a wake once its account closed', () => {
    const { sync, schedule } = setup();
    schedule.resumed();
    schedule.stop();
    vi.advanceTimersByTime(5_000);
    expect(sync.refreshAll).not.toHaveBeenCalled();
  });

  it('shows a rate limit’s pause, and syncs when it’s over', () => {
    const stores = fakeStores({ 'jira.connection': connected });
    const sync = {
      refresh: vi.fn(async () => undefined),
      refreshAll: vi.fn(async () => [] as void[]),
      signedIn: vi.fn(async () => [] as void[]),
      onOnline: () => () => undefined,
    };
    let until: number | null = null;
    let started = () => undefined as void;
    startSyncSchedule({
      sync,
      stores,
      pause: {
        until: () => (until && until > Date.now() ? until : null),
        onChange: (listener) => {
          started = listener;
          return () => undefined;
        },
      },
    });
    until = Date.now() + 60_000;
    started();
    expect(stores.get('jira.pausedUntil')).toBe(until);

    vi.advanceTimersByTime(59_000);
    expect(stores.get('jira.pausedUntil')).toBe(until);
    // Beside the background's looks, one refresh when it ends.
    const looks = sync.refreshAll.mock.calls.length;
    vi.advanceTimersByTime(2_000);
    expect(stores.get('jira.pausedUntil')).toBeNull();
    // The look at 60 s, and the pause's end.
    expect(sync.refreshAll).toHaveBeenCalledTimes(looks + 2);
  });

  it('reads nothing when the testing field changes: it waits', () => {
    const { stores, sync } = setup();
    stores.set('app.preferences', prefs({ testField: 'customfield_9' }));
    expect(sync.refresh).not.toHaveBeenCalled();
    expect(sync.refreshAll).not.toHaveBeenCalled();
  });
});
