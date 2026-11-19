// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { createIssueRepository, type IssueRow } from '../issues';
import { createStatusHistoryRepository, historyKeys } from '../status-history';

const row = (key: string, updatedAt = 1, type = 'Task') =>
  ({
    key,
    id: key.replace(/\D/g, ''),
    project_key: 'NW',
    summary: `${key} summary`,
    status_id: '1',
    status_name: 'To Do',
    status_category: 'new',
    issue_type: type,
    updated_at: updatedAt,
    created_at: 1,
    raw: '{}',
  }) as IssueRow;

const moves = [{ at: 5, fromId: '1', from: 'To Do', toId: '2', to: 'Doing' }];

describe('issues’ status history', () => {
  it('reads again only an issue never read or updated since', () => {
    const db = testDatabase();
    const issues = createIssueRepository(db);
    const history = createStatusHistoryRepository(db);
    issues.replaceList('epic:NW-9', [row('NW-1'), row('NW-2')]);
    history.replace([{ key: 'NW-1', readFor: 1, moves }]);

    expect(history.of(['NW-1', 'NW-2'])).toEqual({ 'NW-1': moves });
    expect(
      history.unread([
        { key: 'NW-1', updatedAt: 1 },
        { key: 'NW-2', updatedAt: 1 },
      ]),
    ).toEqual(['NW-2']);
    expect(history.unread([{ key: 'NW-1', updatedAt: 2 }])).toEqual(['NW-1']);
  });

  it('goes with its issue, and keeps none for an issue not stored', () => {
    const db = testDatabase();
    const issues = createIssueRepository(db);
    const history = createStatusHistoryRepository(db);
    issues.replaceList('epic:NW-9', [row('NW-1')]);
    history.replace([
      { key: 'NW-1', readFor: 1, moves },
      { key: 'NW-3', readFor: 1, moves },
    ]);
    expect(Object.keys(history.of(['NW-1', 'NW-3']))).toEqual(['NW-1']);

    issues.dropList('epic:NW-9');
    expect(history.of(['NW-1'])).toEqual({});
  });
});

describe('which issues a status line reads', () => {
  it('reads a project’s own, done and epics’ issues, epics aside, each once', () => {
    const issues = createIssueRepository(testDatabase());
    issues.replaceList('project:NW', [row('NW-1'), row('NW-9', 1, 'Epic')]);
    issues.replaceList('project-done:NW', [row('NW-2')]);
    issues.replaceList('epic:NW-9', [row('NW-1'), row('NW-3')]);
    expect(historyKeys(issues, 'project:NW').sort()).toEqual([
      'NW-1',
      'NW-2',
      'NW-3',
    ]);
    expect(historyKeys(issues, 'epic:NW-9').sort()).toEqual(['NW-1', 'NW-3']);
  });
});
