// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { TopicSyncStatus } from '../../../shared/data/sync';
import type { Topic } from '../../../shared/data/topics';
import { RECHECK_AFTER, registerWorklogRecheck } from '../recheck';

vi.mock('electron', () => {
  throw new Error('Rules must not import electron.');
});

function setup({ runsAfterSync = true } = {}) {
  const listeners: ((topics: Topic[]) => void)[] = [];
  let inbox: TopicSyncStatus = {
    topic: 'inbox' as Topic,
    state: 'idle',
    lastSyncedAt: null,
  };
  let settle: () => void = () => undefined;
  let settled: Promise<void> = Promise.resolve();
  const timers: { work: () => void; ms: number }[] = [];
  const recheck = vi.fn(() => true);
  const announce = vi.fn();
  registerWorklogRecheck({
    sync: {
      onChanged: (listener) => listeners.push(listener),
      status: () => [inbox],
      settled: () => settled,
    },
    recheck,
    announce,
    runsAfterSync: () => runsAfterSync,
    later: (work, ms) => timers.push({ work, ms }),
  });
  return {
    recheck,
    announce,
    timers,
    change: (...topics: string[]) => {
      for (const listener of listeners) listener(topics as Topic[]);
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
  it('checks once for a burst of weeks, and announces Inbox when it moved', () => {
    const h = setup();
    h.change('worklogs:2026-W44');
    h.change('worklogs:2026-W45', 'inbox');
    h.change('worklogs:2026-W46');
    h.change('list:assigned');
    expect(h.timers).toEqual([
      { work: expect.any(Function), ms: RECHECK_AFTER },
    ]);
    h.fireTimers();
    expect(h.recheck).toHaveBeenCalledTimes(1);
    expect(h.announce).toHaveBeenCalledTimes(1);
    h.change('worklogs:2026-W46');
    h.fireTimers();
    expect(h.recheck).toHaveBeenCalledTimes(2);
  });

  it('leaves it to an inbox sync that runs its rules', async () => {
    const h = setup();
    h.inboxSyncing();
    h.change('worklogs:2026-W45');
    h.fireTimers();
    expect(h.recheck).not.toHaveBeenCalled();
    await h.inboxEnds('idle');
    expect(h.recheck).not.toHaveBeenCalled();
  });

  it('checks after an inbox sync that failed, or with rules off after sync', async () => {
    const failed = setup();
    failed.inboxSyncing();
    failed.change('worklogs:2026-W45');
    failed.fireTimers();
    await failed.inboxEnds('error');
    expect(failed.recheck).toHaveBeenCalledTimes(1);

    const off = setup({ runsAfterSync: false });
    off.inboxSyncing();
    off.change('worklogs:2026-W45');
    off.fireTimers();
    await off.inboxEnds('idle');
    expect(off.recheck).toHaveBeenCalledTimes(1);
  });
});
