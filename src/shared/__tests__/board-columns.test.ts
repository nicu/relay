import { describe, expect, it } from 'vitest';
import { MockIssue, MockIssueStatus } from '../../test/mocks/models.mock';
import {
  boardColumnChoices,
  columnKey,
  groupIssues,
  shownBoardGroups,
  statusColumns,
} from '../workflow';

const todo = MockIssueStatus({ name: 'To Do', category: 'new' });
const doing = MockIssueStatus({
  name: 'In Progress',
  category: 'indeterminate',
});
const review = MockIssueStatus({
  name: 'Code Review',
  category: 'indeterminate',
});
const done = MockIssueStatus({ name: 'Done', category: 'done' });
const statuses = [todo, doing, review, done];

describe('View › Columns', () => {
  it('lists each status when the board is grouped by status', () => {
    const columns = boardColumnChoices('status', statuses);
    expect(columns.map((c) => [c.title, columnKey(c)])).toEqual([
      ['To Do', 'to do'],
      ['In Progress', 'in progress'],
      ['Code Review', 'code review'],
      ['Done', 'done'],
    ]);
  });

  it('lists each status group when grouped by status group', () => {
    const keys = boardColumnChoices('statusGroup', statuses).map(columnKey);
    expect(keys.every((key) => key.startsWith('group:'))).toBe(true);
    expect(keys).toContain('group:in-progress');
  });

  it('lists nothing for a grouping not by status', () => {
    expect(boardColumnChoices('epic', statuses)).toEqual([]);
  });
});

describe('shownBoardGroups', () => {
  const issues = [
    MockIssue({ key: 'A-1', status: todo }),
    MockIssue({ key: 'A-2', status: doing }),
  ];

  it('leaves out an unchecked column, issues and all', () => {
    const columns = statusColumns('statusGroup', issues, statuses);
    const groups = groupIssues(issues, 'statusGroup', columns);
    const shown = shownBoardGroups(groups, columns, ['group:in-progress']);
    expect(shown.flatMap((g) => g.issues.map((i) => i.key))).toEqual(['A-1']);
    expect(shown).toHaveLength(groups.length - 1);
  });

  it('hides a status column by its name', () => {
    const columns = statusColumns('status', issues, statuses);
    const groups = groupIssues(issues, 'status', columns);
    const shown = shownBoardGroups(groups, columns, ['in progress']);
    expect(shown.map((g) => g.title)).not.toContain('In Progress');
    expect(shown.map((g) => g.title)).toContain('To Do');
  });

  it('keeps every group when nothing is unchecked', () => {
    const columns = statusColumns('status', issues, statuses);
    const groups = groupIssues(issues, 'status', columns);
    expect(shownBoardGroups(groups, columns, [])).toEqual(groups);
  });
});
