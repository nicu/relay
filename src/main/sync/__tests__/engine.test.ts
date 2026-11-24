// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { TopicSyncStatus } from '../../../shared/data/sync';
import type { Topic } from '../../../shared/data/topics';
import { testDatabase } from '../../../test/db';
import { createSyncStateRepository } from '../../db/sync-state';
import { SyncEngine } from '../engine';

vi.mock('electron', () => {
  throw new Error('The engine must not import electron.');
});

const TOPIC = 'list:assigned' as Topic;
const offlineError = new Error('offline');

function setup() {
  const syncState = createSyncStateRepository(testDatabase());
  const host = {
    isOnline: true,
    changed: [] as Topic[][],
    statuses: [] as TopicSyncStatus[],
  };
  const sync = new SyncEngine(syncState, (error) => error === offlineError, {
    online: () => host.isOnline,
    announceChanged: (topics) => host.changed.push(topics),
    announceStatus: (status) => host.statuses.push(status),
  });
  return { sync, syncState, host };
}

describe('SyncEngine', () => {
  it('runs one fetch per topic however many ask', async () => {
    const { sync } = setup();
    const fetch = vi.fn(async () => undefined);
    sync.register(TOPIC, fetch);
    await Promise.all([sync.refresh(TOPIC), sync.refresh(TOPIC)]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('never asks Jira for an issue without a key', async () => {
    const { sync } = setup();
    const fetch = vi.fn(async () => undefined);
    sync.registerFamily('issue:', () => fetch);
    await sync.read('issue:' as Topic);
    expect(fetch).not.toHaveBeenCalled();
    await sync.read('issue:PAY-1' as Topic);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('announces a topic with what’s related, to clients and listeners', async () => {
    const { sync, host } = setup();
    const heard = vi.fn();
    sync.register(TOPIC, async () => undefined);
    sync.declareDependencies(
      {
        issues: { listsHolding: () => [] },
        detailTopics: new Set(),
        epicTopics: new Set(),
        projectTopics: new Set(),
        releaseTopics: new Set(),
      },
      [
        {
          name: 'search follows the topic',
          topics: () => ['search' as Topic],
          dependsOn: (changed) => changed === TOPIC,
        },
      ],
    );
    sync.onChanged(heard);
    await sync.refresh(TOPIC);
    expect(host.changed).toEqual([[TOPIC, 'search']]);
    expect(heard).toHaveBeenCalledWith([TOPIC, 'search']);
  });

  it('times main-side listeners once per change, nested ones included', () => {
    const { sync } = setup();
    const timed: number[] = [];
    sync.timeListeners((ms) => timed.push(ms));
    sync.onChanged((topics) => {
      if (topics[0] === TOPIC) sync.changed(['search' as Topic]);
    });
    sync.changed([TOPIC]);
    expect(timed).toHaveLength(1);
    expect(timed[0]).toBeGreaterThanOrEqual(0);
  });

  it('reports syncing, then idle', async () => {
    const { sync, host } = setup();
    sync.register(TOPIC, async () => undefined);
    await sync.refresh(TOPIC);
    expect(host.statuses.map((status) => status.state)).toEqual([
      'syncing',
      'idle',
    ]);
  });

  it('counts a network failure as offline, not a failed read', async () => {
    const { sync, host } = setup();
    sync.register(TOPIC, async () => {
      throw offlineError;
    });
    await sync.refresh(TOPIC);
    expect(host.statuses.at(-1)?.state).toBe('offline');
    expect(sync.failed()).toEqual([]);
  });

  it('keeps and announces a failure with its secrets redacted', () => {
    const { sync, syncState, host } = setup();
    sync.recordFailure(
      TOPIC,
      new Error('Refused https://acme.test/x?token=s3cr3t Bearer abcdef123456'),
    );
    const failed = host.statuses.find((status) => status.state === 'error');
    expect(failed?.error).toBe(
      'Refused https://acme.test/x?… Bearer [redacted]',
    );
    expect(syncState.get(TOPIC).error).toBe(failed?.error);
  });

  it('keeps a failure across restarts, until a read clears it', async () => {
    const { sync, syncState, host } = setup();
    sync.register(TOPIC, async () => {
      throw new Error('Refused');
    });
    await sync.refresh(TOPIC);
    expect(sync.failed()).toEqual([TOPIC]);

    const after = new SyncEngine(syncState, () => false, {
      online: () => true,
      announceChanged: () => undefined,
      announceStatus: (status) => host.statuses.push(status),
    });
    expect(after.failed()).toEqual([TOPIC]);
    after.recordSuccess(TOPIC);
    expect(after.failed()).toEqual([]);
  });

  it('stops reading a dismissed failure until forced', async () => {
    const { sync } = setup();
    const fetch = vi.fn(async () => {
      throw new Error('Refused');
    });
    sync.register(TOPIC, fetch);
    await sync.refresh(TOPIC);
    sync.dismiss(TOPIC);
    expect(sync.failed()).toEqual([]);

    await sync.refresh(TOPIC);
    expect(fetch).toHaveBeenCalledTimes(1);
    await sync.refresh(TOPIC, { force: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('lets a family’s topics refresh when read, not in the sweep', async () => {
    const { sync } = setup();
    const fetch = vi.fn(async () => undefined);
    sync.registerFamily('worklogs:', () => fetch);
    await sync.refreshAll();
    expect(fetch).not.toHaveBeenCalled();

    await sync.read('worklogs:2026-10-26' as Topic);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('tells its listeners the connection came back', () => {
    const { sync } = setup();
    const heard = vi.fn();
    sync.onOnline(heard);
    sync.wentOnline();
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
