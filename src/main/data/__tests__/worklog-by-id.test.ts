// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { topics } from '../../../shared/data/topics';
import { testDatabase } from '../../../test/db';
import { toolHarness } from '../../mcp/__tests__/harness';
import { createActivityRepository } from '../../db/activity';
import { createIssueRepository } from '../../db/issues';
import { createSyncStateRepository } from '../../db/sync-state';
import { createWorklogDraftRepository } from '../../db/worklog-drafts';
import { createWorklogRepository } from '../../db/worklogs';
import { createActivityQueries } from '../activity-queries';
import { runQuery } from '../queries';

// `worklogs.edit { id }` and `timesheet.editDraft { id }` read what they
// open by id (docs/data-layer.md).
describe('reading a worklog or a draft by id', () => {
  it('finds a worklog whatever its week, depending on that week', async () => {
    const { queries, db } = toolHarness();
    const worklogs = createWorklogRepository(db);
    worklogs.replaceWeek('2026-11-16', [
      {
        id: 'w1',
        week: '2026-11-16',
        issue_key: 'NW-1',
        issue_summary: 'Fix it',
        epic_key: null,
        epic_summary: null,
        started_at: 1_000,
        seconds: 3600,
        comment: 'Paired',
        raw: '{}',
      },
    ]);
    const found = await runQuery(queries, 'worklog', { id: 'w1' });
    expect(found.data).toMatchObject({
      id: 'w1',
      issueKey: 'NW-1',
      seconds: 3600,
      comment: 'Paired',
    });
    expect(found.dependsOn).toEqual([topics.worklogs('2026-11-16')]);
    expect((await runQuery(queries, 'worklog', { id: 'gone' })).data).toBe(
      null,
    );
  });

  it('finds a draft as the Timesheet shows it, or null', () => {
    const db = testDatabase();
    const drafts = createWorklogDraftRepository(db);
    const queries = createActivityQueries({
      activity: createActivityRepository(db),
      issues: createIssueRepository(db),
      worklogs: createWorklogRepository(db),
      syncState: createSyncStateRepository(db),
      repositories: () => [],
      projects: () => ['PAY'],
      drafts,
      preferences: () => DEFAULT_PREFERENCES,
      calendar: () => ({ workingDays: [1, 2, 3, 4, 5], daysOff: [] }),
      me: () => 'me-1',
    });
    drafts.replaceRange('2026-11-16', '2026-11-17', [
      {
        id: 'draft-1',
        day: '2026-11-16',
        issueKey: 'PAY-1',
        startedAt: 1_000,
        seconds: 1800,
        carried: false,
        reason: '1 commit',
        evidence: [],
        pinned: true,
      },
    ]);
    expect(queries.worklogDraft({ id: 'draft-1' }).data).toMatchObject({
      id: 'draft-1',
      issueKey: 'PAY-1',
      seconds: 1800,
      pinned: true,
    });
    expect(queries.worklogDraft({ id: 'draft-2' }).data).toBe(null);
  });
});
