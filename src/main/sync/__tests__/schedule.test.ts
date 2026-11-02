// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { startSyncSchedule } from '../schedule';
import { fakeStores } from './issue-data-harness';

const connected = { status: 'connected' } as never;
const signedOut = { status: 'start' } as never;

function setup(connection = connected) {
  const stores = fakeStores({ 'jira.connection': connection });
  let wentOnline = () => undefined as void;
  const sync = {
    refresh: vi.fn(async () => undefined),
    refreshAll: vi.fn(async () => [] as void[]),
    onOnline: (listener: () => void) => {
      wentOnline = listener;
      return () => undefined;
    },
  };
  const schedule = startSyncSchedule({ sync, stores });
  return { stores, sync, schedule, online: () => wentOnline() };
}

const prefs = (change: Partial<typeof DEFAULT_PREFERENCES>) => ({
  ...DEFAULT_PREFERENCES,
  ...change,
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('the sync schedule', () => {
  it('forces a sync on connecting, not on staying connected', () => {
    const { stores, sync } = setup(signedOut);
    stores.set('jira.connection', connected);
    stores.set('jira.connection', connected);
    expect(sync.refreshAll).toHaveBeenCalledTimes(1);
    expect(sync.refreshAll).toHaveBeenCalledWith({ force: true });
  });

  it('refreshes on the interval while connected, not signed out', () => {
    const { stores, sync } = setup();
    vi.advanceTimersByTime(DEFAULT_PREFERENCES.syncEveryMinutes * 60_000);
    expect(sync.refreshAll).toHaveBeenCalledTimes(1);

    stores.set('jira.connection', signedOut);
    vi.advanceTimersByTime(DEFAULT_PREFERENCES.syncEveryMinutes * 60_000);
    expect(sync.refreshAll).toHaveBeenCalledTimes(1);
  });

  it('follows a new "Sync every"', () => {
    const { stores, sync } = setup();
    stores.set('app.preferences', prefs({ syncEveryMinutes: 1 }));
    vi.advanceTimersByTime(60_000);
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
    vi.advanceTimersByTime(5_000);
    expect(sync.refreshAll).toHaveBeenCalledTimes(1);
  });

  it('reads issues again when the testing field changes', () => {
    const { stores, sync } = setup();
    stores.set('app.preferences', prefs({ testField: 'customfield_9' }));
    expect(sync.refresh.mock.calls).toEqual([
      [topics.list('assigned'), { force: true }],
      [topics.inbox(), { force: true }],
    ]);
  });
});
