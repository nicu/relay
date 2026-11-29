// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { topics } from '../../../../shared/data/topics';
import { testDatabase } from '../../../../test/db';
import { createIssueRepository } from '../../../db/issues';
import { createSettings } from '../../../db/settings';
import { createSyncStateRepository } from '../../../db/sync-state';
import { SyncEngine } from '../../engine';
import { registerReleaseListTopics } from '../release-lists';

describe('the Releases page’s list', () => {
  it('is read only while the page is in use, not by every sweep', async () => {
    const db = testDatabase();
    const syncState = createSyncStateRepository(db);
    const settings = createSettings(db);
    settings.set('jira.versions', {
      A: [{ versionId: '1', name: 'BE - 3.8.3' }],
    });
    const sync = new SyncEngine(syncState, () => false, {
      online: () => true,
      announceStatus: () => undefined,
    });
    registerReleaseListTopics({
      client: () => null,
      db,
      issues: createIssueRepository(db),
      settings,
      site: {} as never,
      sync,
      syncState,
    });
    const refresh = vi.spyOn(sync, 'refresh');
    await sync.refreshAll();
    expect(refresh).not.toHaveBeenCalled();

    // Opened: it and its releases, and again while it's in use.
    await sync.read(topics.list('releases'));
    expect(refresh).toHaveBeenCalledWith(topics.list('release:BE - 3.8.3'), {
      force: false,
    });
    refresh.mockClear();
    await sync.refreshAll();
    expect(refresh).toHaveBeenCalledWith(topics.list('releases'), {});
  });
});
