import { describe, expect, it } from 'vitest';
import { MockEpicChild } from '../../test/mocks/issue-models.mock';
import { MockEpicProgress } from '../../test/mocks/src/shared/epic.mock';
import { MockIssueStatus } from '../../test/mocks/models.mock';
import { epicIssueGroups, epicSize, splitDrafts } from '../epic-page';
import { EPIC_COLUMNS } from '../workflow';

describe('epicSize', () => {
  it('adds points when the epic has them', () => {
    const progress = MockEpicProgress({ unit: 'points', total: 27 });
    expect(epicSize(10, progress)).toBe('10 issues · 27 pts');
  });

  it('counts issues otherwise', () => {
    const progress = MockEpicProgress({ unit: 'issues', total: 10 });
    expect(epicSize(10, progress)).toBe('10 issues');
    expect(epicSize(1, undefined)).toBe('1 issue');
  });
});

describe('epicIssueGroups', () => {
  const status = MockIssueStatus({ name: 'To Do', category: 'new' });

  it('keeps drafts apart and groups the rest by the columns', () => {
    const draft = MockEpicChild({ key: 'D-1', status });
    const child = MockEpicChild({ key: 'A-1', status });
    const { drafts, groups } = epicIssueGroups(
      [draft, child],
      'status',
      EPIC_COLUMNS,
    );
    expect(drafts.map((d) => d.key)).toEqual(['D-1']);
    expect(groups.flatMap((g) => g.issues.map((i) => i.key))).toEqual(['A-1']);
  });
});

describe('splitDrafts', () => {
  it('puts drafts apart from the rest, each in order', () => {
    const keys = ['A-2', 'D-2', 'A-1', 'D-1'].map((key) =>
      MockEpicChild({ key }),
    );
    const { drafts, rest } = splitDrafts(keys);
    expect(drafts.map((d) => d.key)).toEqual(['D-2', 'D-1']);
    expect(rest.map((r) => r.key)).toEqual(['A-2', 'A-1']);
  });
});
