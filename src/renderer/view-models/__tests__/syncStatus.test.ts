import { describe, expect, it } from 'vitest';
import { overallSync } from '../../../shared/data/sync';
import { outboxHeading, sidebarSyncView, syncMarkView } from '../syncStatus';

describe('syncMarkView', () => {
  it('shows why Jira refused it first', () => {
    expect(
      syncMarkView('comment', { syncError: 'No access', pending: true }),
    ).toEqual({
      state: 'failed',
      title: 'Jira refused the comment: No access',
    });
  });

  it('shows one still waiting', () => {
    expect(syncMarkView('comment', { pending: true })).toEqual({
      state: 'pending',
      title: 'Comment not in Jira yet',
    });
  });

  it('shows nothing once it’s in Jira', () => {
    expect(syncMarkView('comment', {})).toBeUndefined();
    expect(syncMarkView('comment')).toBeUndefined();
  });
});

describe('sidebarSyncView', () => {
  const at = { lastSyncedAt: 0, now: 2 * 60_000 };

  it('stays quiet when all is in Jira, saying when it last synced', () => {
    expect(sidebarSyncView({ state: 'synced' }, at)).toMatchObject({
      lead: { dot: 'ok' },
      label: 'Synced 2 minutes ago',
    });
    expect(
      sidebarSyncView({ state: 'synced' }, { ...at, lastSyncedAt: null }),
    ).toMatchObject({ label: 'Synced' });
  });

  it('says what waits while offline', () => {
    expect(
      sidebarSyncView({ state: 'offline', waiting: 3, signedOut: false }, at),
    ).toMatchObject({ label: 'Offline', count: 3, countNoun: 'waiting' });
    expect(
      sidebarSyncView({ state: 'offline', waiting: 1, signedOut: true }, at),
    ).toMatchObject({ label: 'Signed out', count: 1 });
  });

  it('says until when Jira’s rate limit pauses it, over a failed read', () => {
    // 14:31:10: over by 14:32.
    const until = new Date(2026, 10, 22, 14, 31, 10).getTime();
    const outbox = { entries: [], paused: false } as never;
    const sync = overallSync('error', false, outbox, 3, until);
    expect(sidebarSyncView(sync, at)).toMatchObject({
      label: 'Paused by Jira until 14:32',
    });
    expect(outboxHeading('error', outbox, 3, { until })).toMatchObject({
      title: 'Paused by Jira',
      sentence: expect.stringContaining('14:32'),
    });
  });

  it('says what it reads while reading', () => {
    expect(
      sidebarSyncView(
        { state: 'sending', waiting: 0 },
        { ...at, syncing: '40 epics, 2 projects' },
      ),
    ).toMatchObject({ label: 'Syncing · 40 epics, 2 projects' });
  });

  it('shows Fetch Everything’s progress', () => {
    expect(
      sidebarSyncView(
        { state: 'fetching' },
        { ...at, fetching: 'issues 40 of 120' },
      ),
    ).toMatchObject({ label: 'Fetching everything · issues 40 of 120' });
  });
});
