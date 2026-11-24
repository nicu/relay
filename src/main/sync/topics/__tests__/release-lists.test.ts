// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { topics, type Topic } from '../../../../shared/data/topics';
import { testDatabase } from '../../../../test/db';
import { createIssueRepository } from '../../../db/issues';
import { createSettings } from '../../../db/settings';
import { createSyncStateRepository } from '../../../db/sync-state';
import { toIssueRow } from '../../../jira/issues';
import { issueDto } from '../../__tests__/issue-data-harness';
import { SyncEngine } from '../../engine';
import { registerReleaseListTopics } from '../release-lists';

describe('the Releases page’s list', () => {
  it('changes with any release’s list, once, without announcing itself again', () => {
    const db = testDatabase();
    const issues = createIssueRepository(db);
    const syncState = createSyncStateRepository(db);
    const announced: Topic[][] = [];
    const sync = new SyncEngine(syncState, () => false, {
      online: () => true,
      announceChanged: (changed) => announced.push(changed),
      announceStatus: () => undefined,
    });
    const { releaseTopics } = registerReleaseListTopics({
      client: () => null,
      issues,
      settings: createSettings(db),
      site: {} as never,
      sync,
      syncState,
    });
    // A release's list read: the table reaches every release list.
    releaseTopics.add(topics.list('release:#4.2'));
    sync.declareDependencies({
      issues,
      detailTopics: new Set(),
      epicTopics: new Set(),
      projectTopics: new Set(),
      releaseTopics,
    });
    const page = topics.list('releases');
    sync.changed([topics.list('release:#4.2')]);
    expect(announced).toHaveLength(1);
    expect(announced[0]).toContain(page);
    sync.changed([page]);
    expect(announced).toHaveLength(2);
    sync.changed([topics.releases()]);
    expect(announced[2]).toContain(page);
  });

  it('changes with an issue on one of its releases', () => {
    const db = testDatabase();
    const issues = createIssueRepository(db);
    const announced: Topic[][] = [];
    const syncState = createSyncStateRepository(db);
    const sync = new SyncEngine(syncState, () => false, {
      online: () => true,
      announceChanged: (changed) => announced.push(changed),
      announceStatus: () => undefined,
    });
    registerReleaseListTopics({
      client: () => null,
      issues,
      settings: createSettings(db),
      site: {} as never,
      sync,
      syncState,
    });
    sync.declareDependencies({
      issues,
      detailTopics: new Set(),
      epicTopics: new Set(),
      projectTopics: new Set(),
      releaseTopics: new Set(),
    });
    for (const key of ['NW-1', 'NW-2'])
      issues.upsertRows([toIssueRow(issueDto(key))!]);
    issues.joinList('release:#4.2', 'NW-1');

    sync.changed([topics.issue('NW-1')]);
    expect(announced[0]).toContain(topics.list('releases'));
    sync.changed([topics.issue('NW-2')]);
    expect(announced[1]).not.toContain(topics.list('releases'));
  });

  it('is read only while the page is in use, not by every sweep', async () => {
    const db = testDatabase();
    const syncState = createSyncStateRepository(db);
    const settings = createSettings(db);
    settings.set('jira.versions', {
      A: [{ versionId: '1', name: 'BE - 3.8.3' }],
    });
    const sync = new SyncEngine(syncState, () => false, {
      online: () => true,
      announceChanged: () => undefined,
      announceStatus: () => undefined,
    });
    registerReleaseListTopics({
      client: () => null,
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
