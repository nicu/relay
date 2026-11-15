import { describe, expect, it } from 'vitest';
import { sidebarSyncView, syncMarkView } from '../syncStatus';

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

  it('says product knowledge is syncing, and how far, once Jira is synced', () => {
    const knowledge = { label: 'Reading relay-web', count: '1,240 of 3,900' };
    expect(sidebarSyncView({ state: 'synced' }, { ...at, knowledge })).toEqual({
      lead: { icon: 'syncing', spin: true },
      label: 'Knowledge · Reading relay-web · 1,240 of 3,900',
    });
    // Jira's own state comes first: changes waiting outrank it.
    expect(
      sidebarSyncView({ state: 'sending', waiting: 2 }, { ...at, knowledge })
        .label,
    ).not.toContain('Knowledge');
  });

  it('says what waits while offline', () => {
    expect(
      sidebarSyncView({ state: 'offline', waiting: 3, signedOut: false }, at),
    ).toMatchObject({ label: 'Offline', count: 3, countNoun: 'waiting' });
    expect(
      sidebarSyncView({ state: 'offline', waiting: 1, signedOut: true }, at),
    ).toMatchObject({ label: 'Signed out', count: 1 });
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
        { ...at, fetching: 'issues 40 / 120' },
      ),
    ).toMatchObject({ label: 'Fetching everything · issues 40 / 120' });
  });
});
