// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Topic } from '../../../shared/data/topics';
import {
  DEFAULT_PREFERENCES,
  type Preferences,
} from '../../../shared/settings';
import { startSyncSchedule } from '../schedule';
import { fakeStores, issueHarness } from './issue-data-harness';

// The real engine and schedule, on a clock: Settings › Sync every is how
// long what's synced stays fresh, whatever asks for it.
const MINUTE = 60_000;
const FIXED = 'test:fixed' as Topic;
const PAGE = 'test-page:open' as Topic;

function setup(change: Partial<Preferences>) {
  const preferences = { ...DEFAULT_PREFERENCES, ...change };
  const stores = fakeStores({ 'app.preferences': preferences });
  const { data, net } = issueHarness({ stores });
  const { sync } = data;
  const fetched = { fixed: [] as number[], page: [] as number[] };
  const start = Date.now();
  const minute = () => (Date.now() - start) / MINUTE;
  sync.register(FIXED, async () => void fetched.fixed.push(minute()));
  sync.registerFamily(
    'test-page:',
    () => async () => void fetched.page.push(minute()),
  );
  // Only the two above: the composed ones' fakes don't answer every read.
  vi.spyOn(sync, 'topics').mockReturnValue([FIXED]);
  const schedule = startSyncSchedule({ sync, stores });
  stop = schedule.stop;
  const pass = (minutes: number) =>
    vi.advanceTimersByTimeAsync(minutes * MINUTE);
  return { sync, stores, schedule, fetched, net, preferences, pass };
}

let stop = () => undefined as void;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 10, 22, 12) });
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe('Sync every', () => {
  it.each([5, 15, 30, 60] as const)(
    '%i min holds for pages read meanwhile',
    async (every) => {
      const { sync, fetched, pass } = setup({
        syncEveryMinutes: every,
      });
      for (let at = 0; at <= 120; at++) {
        await sync.read(FIXED);
        await sync.read(PAGE);
        await pass(1);
      }
      const due = Array.from({ length: 120 / every + 1 }, (_, i) => i * every);
      expect(fetched.fixed).toEqual(due);
      expect(fetched.page).toEqual(due);
    },
  );

  it.each([5, 15, 30, 60] as const)(
    '%i min is when it syncs by itself, not twice that',
    async (every) => {
      const { sync, fetched, pass } = setup({ syncEveryMinutes: every });
      // Read between two of the timer's ticks, as a page opened then is.
      await pass(0.6);
      await sync.refresh(FIXED);
      await pass(every + 0.5);
      expect(fetched.fixed).toHaveLength(2);
    },
  );

  it('keeps a page just read in the background sync for a whole hour’s wait', async () => {
    const { sync, fetched, pass } = setup({ syncEveryMinutes: 60 });
    await sync.read(PAGE);
    await pass(61);
    expect(fetched.page).toHaveLength(2);
  });

  it('follows a change by the next look, within a minute', async () => {
    const { sync, stores, fetched, preferences, pass } = setup({
      syncEveryMinutes: 60,
    });
    await sync.refresh(FIXED);
    await pass(10);
    expect(fetched.fixed).toHaveLength(1);
    stores.set('app.preferences', { ...preferences, syncEveryMinutes: 5 });
    await pass(1);
    expect(fetched.fixed).toHaveLength(2);
  });

  it('doesn’t hold Refresh', async () => {
    const { sync, fetched } = setup({ syncEveryMinutes: 60 });
    await sync.refresh(FIXED);
    await sync.refresh(FIXED, { force: true });
    expect(fetched.fixed).toHaveLength(2);
  });

  it('retries a failed read by itself only as often', async () => {
    const { sync, pass } = setup({ syncEveryMinutes: 15 });
    const fails = vi.fn(async () => {
      throw new Error('Refused');
    });
    sync.register(FIXED, fails);
    await sync.refresh(FIXED);
    await pass(14);
    expect(fails).toHaveBeenCalledTimes(1);
    await pass(1.5);
    expect(fails).toHaveBeenCalledTimes(2);
  });

  it('waits a whole one after a wake, with Sync on wake off', async () => {
    const { sync, schedule, fetched, pass } = setup({
      syncEveryMinutes: 5,
      syncOnWake: false,
    });
    await sync.refresh(FIXED);
    vi.setSystemTime(Date.now() + 8 * 60 * MINUTE);
    schedule.resumed();
    await pass(4);
    expect(fetched.fixed).toHaveLength(1);
    await pass(1.5);
    expect(fetched.fixed).toHaveLength(2);
  });
});
