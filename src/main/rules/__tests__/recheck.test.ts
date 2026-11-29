// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { TopicSyncStatus } from '../../../shared/data/sync';
import type { Topic } from '../../../shared/data/topics';
import { RECHECK_AFTER, registerWorklogRecheck } from '../recheck';

vi.mock('electron', () => {
  throw new Error('Rules must not import electron.');
});

function setup({ runsAfterSync = true } = {}) {
  const listeners: (() => void)[] = [];
  let inbox: TopicSyncStatus = {
    topic: 'inbox' as Topic,
    state: 'idle',
    lastSyncedAt: null,
  };
  let settle: () => void = () => undefined;
  let settled: Promise<void> = Promise.resolve();
  const timers: { work: () => void; ms: number }[] = [];
  const recheck = vi.fn();
  registerWorklogRecheck({
    sync: {
      status: () => [inbox],
      settled: () => settled,
    },
    worklogsWritten: (listener) => void listeners.push(listener),
    recheck,
    runsAfterSync: () => runsAfterSync,
    later: (work, ms) => timers.push({ work, ms }),
  });
  return {
    recheck,
    timers,
    /** A write to the worklogs committed (a week synced, time logged). */
    written: () => {
      for (const listener of listeners) listener();
    },
    fireTimers: () => {
      for (const { work } of timers.splice(0)) work();
    },
    inboxSyncing: () => {
      inbox = { ...inbox, state: 'syncing' };
      settled = new Promise((resolve) => (settle = resolve));
    },
    inboxEnds: async (state: TopicSyncStatus['state']) => {
      inbox = { ...inbox, state };
      settle();
      await settled;
      await Promise.resolve();
    },
  };
}

describe('the worklog recheck', () => {
  it('checks once for a burst of weeks', () => {
    const h = setup();
    h.written();
    h.written();
    h.written();
    expect(h.timers).toEqual([
      { work: expect.any(Function), ms: RECHECK_AFTER },
    ]);
    h.fireTimers();
    expect(h.recheck).toHaveBeenCalledTimes(1);
    h.written();
    h.fireTimers();
    expect(h.recheck).toHaveBeenCalledTimes(2);
  });

  it('leaves it to an inbox sync that runs its rules', async () => {
    const h = setup();
    h.inboxSyncing();
    h.written();
    h.fireTimers();
    expect(h.recheck).not.toHaveBeenCalled();
    await h.inboxEnds('idle');
    expect(h.recheck).not.toHaveBeenCalled();
  });

  it('checks after an inbox sync that failed, or with rules off after sync', async () => {
    const failed = setup();
    failed.inboxSyncing();
    failed.written();
    failed.fireTimers();
    await failed.inboxEnds('error');
    expect(failed.recheck).toHaveBeenCalledTimes(1);

    const off = setup({ runsAfterSync: false });
    off.inboxSyncing();
    off.written();
    off.fireTimers();
    await off.inboxEnds('idle');
    expect(off.recheck).toHaveBeenCalledTimes(1);
  });
});
