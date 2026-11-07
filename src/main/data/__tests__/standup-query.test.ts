// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { dayStart, HOUR_MS } from '../../../shared/calendar';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { testDatabase } from '../../../test/db';
import { createActivityRepository } from '../../db/activity';
import { createInboxRepository, type StoredEvent } from '../../db/inbox';
import { createIssueRepository, type IssueRow } from '../../db/issues';
import { createSyncStateRepository } from '../../db/sync-state';
import { createWorklogDraftRepository } from '../../db/worklog-drafts';
import { createWorklogRepository } from '../../db/worklogs';
import { createActivityQueries } from '../activity-queries';

// Fri 6 Nov 2026, then Mon 9 Nov.
const FRIDAY = '2026-11-06';
const MONDAY = '2026-11-09';
const ME = 'me-1';

const row = (key: string, fields: Partial<IssueRow> = {}): IssueRow => ({
  key,
  id: key.replace(/\D/g, ''),
  project_key: key.split('-')[0],
  summary: `${key} summary`,
  status_id: '3',
  status_name: 'In Progress',
  status_category: 'indeterminate',
  issue_type: 'Task',
  parent_key: null,
  parent_summary: null,
  epic_key: null,
  epic_summary: null,
  assignee_id: ME,
  created_at: 1,
  updated_at: 1,
  raw: '{}',
  ...fields,
});

const own = (id: string, key: string, at: number): StoredEvent => ({
  id,
  issueKey: key,
  type: 'comment',
  at,
  body: 'Looked into it',
  self: true,
});

function world() {
  const db = testDatabase();
  const issues = createIssueRepository(db);
  const activity = createActivityRepository(db);
  const queries = createActivityQueries({
    activity,
    issues,
    worklogs: createWorklogRepository(db),
    syncState: createSyncStateRepository(db),
    repositories: () => [{ id: 'repo-1', name: 'web', path: '/web' }],
    projects: () => ['PAY'],
    drafts: createWorklogDraftRepository(db),
    preferences: () => DEFAULT_PREFERENCES,
    calendar: () => ({ workingDays: [1, 2, 3, 4, 5], daysOff: [] }),
    me: () => ME,
  });
  return { db, issues, activity, queries };
}

describe('the standup query on a real schema', () => {
  it("reads Friday's own work on a Monday, and the user's issues for Today", () => {
    const { db, issues, activity, queries } = world();
    issues.replaceList('assigned', [
      row('PAY-1'),
      row('PAY-2', { updated_at: 5 }),
      row('PAY-3', { assignee_id: 'someone' }),
    ]);
    createInboxRepository(db).upsertEvents([
      own('e1', 'PAY-1', dayStart(FRIDAY) + 10 * HOUR_MS),
    ]);
    // A commit in a repository shared with another site names its key.
    activity.replaceCommits('repo-1', 0, [
      {
        repoId: 'repo-1',
        sha: 'abc1234',
        at: dayStart(FRIDAY) + 11 * HOUR_MS,
        subject: 'OTHER-9 fix',
        issueKeys: ['OTHER-9'],
        branch: 'feature/OTHER-9',
      },
    ]);

    const { data } = queries.standup({ date: MONDAY });
    expect(data.previous).toBe(FRIDAY);
    expect(data.yesterday.map((l) => [l.issueKey, l.said])).toEqual([
      ['PAY-1', '1 comment'],
    ]);
    expect(data.today.map((l) => l.issueKey)).toEqual(['PAY-1', 'PAY-2']);
    expect(data.blockers).toEqual([]);
  });

  it('says why there is nothing to report', () => {
    const { queries } = world();
    expect(queries.standup({ date: MONDAY }).data.empty).toBe(
      'No activity in the last 14 days',
    );
  });
});
