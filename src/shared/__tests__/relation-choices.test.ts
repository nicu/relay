import { describe, expect, it } from 'vitest';
import { MockIssue, MockIssueStatus } from '../../test/mocks/models.mock';
import { relationChoices } from '../issue-relations';
import {
  blockedByChoice,
  linkedKeys,
  relationPool,
  unlinkedIssues,
} from '../relation-choices';

const open = (key: string) =>
  MockIssue({ key, status: MockIssueStatus({ category: 'indeterminate' }) });
const done = (key: string) =>
  MockIssue({ key, status: MockIssueStatus({ category: 'done' }) });

describe('relationPool', () => {
  it('leads with the epic’s open issues and ends with its done ones', () => {
    const pool = relationPool([done('A-1'), open('A-2')], [open('B-1')]);
    expect(pool.map((issue) => issue.key)).toEqual(['A-2', 'B-1', 'A-1']);
  });
});

describe('linkedKeys', () => {
  it('skips the issue and what is linked this way, not other ways', () => {
    const related = [
      { key: 'A-2', relation: 'Blocks' },
      { key: 'A-3', relation: 'Relates to' },
    ];
    expect(linkedKeys('A-1', related, 'Blocks')).toEqual(
      new Set(['A-1', 'A-2']),
    );
  });
});

describe('unlinkedIssues', () => {
  it('offers each issue once, up to the limit', () => {
    const skip = new Set(['A-1']);
    const issues = ['A-1', 'A-2', 'A-2', 'A-3', 'A-4'].map((key) => ({ key }));
    expect(unlinkedIssues(issues, skip, 2)).toEqual([
      { key: 'A-2' },
      { key: 'A-3' },
    ]);
  });
});

describe('blockedByChoice', () => {
  it('opens Blocked by, whatever the order', () => {
    const choices = relationChoices([]);
    const choice = blockedByChoice([...choices].reverse());
    expect(choice?.label).toBe('Blocked by');
  });

  it('has nothing to open without relations', () => {
    expect(blockedByChoice([])).toBeUndefined();
  });
});
