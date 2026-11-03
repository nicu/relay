import { describe, expect, it } from 'vitest';
import { MockEpicChild } from '../../test/mocks/issue-models.mock';
import { MockEpicProgress } from '../../test/mocks/src/shared/epic.mock';
import { MockIssueStatus } from '../../test/mocks/models.mock';
import { epicProgress, epicReleases } from '../epic';
import { epicIssueGroups, epicSize, splitDrafts } from '../epic-page';
import { epicTimeline } from '../epic-timeline';
import { EPIC_COLUMNS } from '../workflow';

const issuesKeyed = (...keys: string[]) =>
  keys.map((key) => MockEpicChild({ key }));

describe('epicSize', () => {
  it('adds points when the epic has them', () => {
    const progress = MockEpicProgress({ unit: 'points', total: 27 });
    const children = issuesKeyed(
      ...Array.from({ length: 10 }, (_, i) => `A-${i + 1}`),
    );
    expect(epicSize(children, progress)).toBe('10 issues · 27 pts');
  });

  it('counts issues otherwise', () => {
    const progress = MockEpicProgress({ unit: 'issues', total: 2 });
    expect(epicSize(issuesKeyed('A-1', 'A-2'), progress)).toBe('2 issues');
    expect(epicSize(issuesKeyed('A-1'), undefined)).toBe('1 issue');
  });

  it("leaves drafts out, and says nothing when there's only drafts", () => {
    expect(epicSize(issuesKeyed('A-1', 'D-1', 'D-2'), undefined)).toBe(
      '1 issue',
    );
    expect(epicSize(issuesKeyed('D-1'), undefined)).toBeUndefined();
  });
});

describe("an epic's counts leave its drafts out", () => {
  const todo = MockIssueStatus({ name: 'To Do', category: 'new' });
  const done = MockIssueStatus({ name: 'Done', category: 'done' });
  const now = Date.UTC(2026, 10, 3);
  const children = [
    MockEpicChild({ key: 'A-1', status: done, fixVersions: ['1.0'] }),
    MockEpicChild({ key: 'A-2', status: todo, fixVersions: ['1.0'] }),
    MockEpicChild({
      key: 'D-1',
      status: todo,
      fixVersions: ['1.0'],
      points: 8,
      createdAt: now - 1000,
    }),
  ];

  it('in the progress bar: its total, its buckets, its unit and done', () => {
    const progress = epicProgress(children);
    expect(progress.unit).toBe('issues');
    expect(progress.total).toBe(2);
    expect(progress.done).toBe(0.5);
    expect(
      progress.buckets.find((part) => part.bucket === 'todo')?.amount,
    ).toBe(1);
  });

  it('in its releases', () => {
    expect(epicReleases(children)).toEqual([
      { name: '1.0', done: 1, total: 2 },
    ]);
  });

  it("in the burn-up's scope, while the draft keeps its bar", () => {
    const timeline = epicTimeline(
      children.map((child) => ({ ...child, createdAt: now - 1000 })),
      { now, weekStartsOn: 1 },
    );
    expect(timeline.unit).toBe('issues');
    expect(timeline.scopeNow).toBe(2);
    expect(Object.keys(timeline.bars)).toEqual(['A-1', 'A-2', 'D-1']);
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
