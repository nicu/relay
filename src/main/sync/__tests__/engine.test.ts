// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { onWritten } from '../../db/tables';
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
  const db = testDatabase();
  const syncState = createSyncStateRepository(db);
  const host = {
    isOnline: true,
    statuses: [] as TopicSyncStatus[],
  };
  const sync = new SyncEngine(syncState, (error) => error === offlineError, {
    online: () => host.isOnline,
    announceStatus: (status) => host.statuses.push(status),
  });
  return { sync, syncState, host, db };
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

  it('writes when its topic synced: windows hear it by table', async () => {
    const { sync, db } = setup();
    const heard = vi.fn();
    onWritten(db, ['sync_state'], heard);
    sync.register(TOPIC, async () => undefined);
    await sync.refresh(TOPIC);
    expect(heard).toHaveBeenCalled();
  });

  it('keeps no status of an issue that synced fine, only of one that failed', async () => {
    const { sync, host, syncState } = setup();
    sync.register(TOPIC, async () => undefined);
    sync.registerFamily('issue:', (topic) => async () => {
      if (topic === 'issue:NW-2') throw new Error('Gone');
    });
    await sync.refresh(TOPIC);
    await sync.read('issue:NW-1' as Topic);
    await sync.read('issue:NW-2' as Topic);

    // Windows still hear it went idle.
    expect(
      host.statuses.map(({ topic, state }) => `${topic} ${state}`),
    ).toContain('issue:NW-1 idle');
    expect(
      sync
        .status()
        .map((status) => status.topic)
        .sort(),
    ).toEqual(['issue:NW-2', TOPIC]);
    // Nor of those a past run synced.
    const next = new SyncEngine(syncState, () => false, {
      online: () => true,
      announceStatus: () => undefined,
    });
    expect(
      next
        .status()
        .map((status) => status.topic)
        .sort(),
    ).toEqual(['issue:NW-2', TOPIC]);

    sync.reset();
    expect(sync.status()).toEqual([]);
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

  it('reads a fresh topic found offline again once back online', async () => {
    const { sync, host } = setup();
    const fetch = vi.fn(async () => undefined);
    sync.register(TOPIC, fetch);
    await sync.refresh(TOPIC);
    host.isOnline = false;
    await sync.refresh(TOPIC, { force: true });
    expect(host.statuses.at(-1)?.state).toBe('offline');
    host.isOnline = true;
    await sync.refresh(TOPIC);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(host.statuses.at(-1)?.state).toBe('idle');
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
