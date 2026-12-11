import { describe, expect, it } from 'vitest';
import { MockEpicChild } from '../../test/mocks/issue-models.mock';
import { MockIssueRef, MockIssueStatus } from '../../test/mocks/models.mock';
import {
  arrangeProjects,
  arrangementAfter,
  arrangementWithHidden,
  NO_ARRANGEMENT,
  shownProjectKeys,
  projectEpics,
  projectFigures,
  projectSummary,
  releaseIssues,
} from '../projects';

const epic = (key: string, summary = key) => MockIssueRef({ key, summary });

describe('projectEpics', () => {
  const projects = (over = {}) =>
    projectEpics({
      open: [],
      epics: [],
      projects: [],
      ...over,
    });

  it('lists every project first, even with no epics, then epics’ others', () => {
    const items = projects({
      projects: [
        { key: 'ZED', name: 'Zed' },
        { key: 'BOX', name: 'Box' },
      ],
      epics: [epic('ABC-1')],
    });
    expect(items.map((p) => p.key)).toEqual(['BOX', 'ZED', 'ABC']);
  });

  it('counts your open issues per epic, busiest first', () => {
    const quiet = epic('PAY-1', 'A quiet one');
    const busy = epic('PAY-2', 'Busy');
    const [pay] = projects({
      epics: [quiet],
      open: [{ epic: busy }, { epic: busy }, {}],
    });
    expect(pay.epics.map((e) => [e.epic.key, e.mine])).toEqual([
      ['PAY-2', 2],
      ['PAY-1', 0],
    ]);
  });

  it('names a project from Jira’s list, else its key', () => {
    const items = projects({
      projects: [{ key: 'PAY', name: 'Payments' }],
      epics: [epic('OPS-1')],
    });
    expect(items.map((p) => p.name)).toEqual(['Payments', 'OPS']);
  });
});

describe('projectSummary', () => {
  const done = MockIssueStatus({ name: 'Done', category: 'done' });
  const todo = MockIssueStatus({ name: 'To Do', category: 'new' });
  const issue = (key: string, over = {}) =>
    MockEpicChild({
      key,
      type: 'Story',
      status: todo,
      parent: undefined,
      assigneeId: 'sam',
      points: undefined,
      fixVersions: [],
      ...over,
    });

  it('counts each issue once, from its list and its epic’s', () => {
    const page = projectSummary(
      [issue('APP-1'), issue('APP-1'), issue('APP-2', { status: done })],
      [],
    );
    expect(page.progress.total).toBe(2);
    expect(page.progress.done).toBe(0.5);
  });

  it('counts epics apart and leaves subtasks out', () => {
    const page = projectSummary(
      [
        issue('APP-1', { type: 'Epic' }),
        issue('APP-3'),
        issue('APP-4', { type: 'Sub-task', parent: MockIssueRef() }),
      ],
      [],
    );
    expect(page.progress.total).toBe(1);
    expect(page.issues.map((one) => one.key)).toEqual(['APP-3']);
  });

  it('gives what’s open and what nobody has', () => {
    const page = projectSummary(
      [
        issue('APP-1', { assigneeId: undefined }),
        issue('APP-2'),
        issue('APP-3', { status: done, assigneeId: undefined }),
      ],
      [],
    );
    expect([page.open, page.unassigned]).toEqual([2, 1]);
    expect(projectFigures(page, { now: 0 })).toBe('2 open · 1 unassigned');
  });

  it('names its epics and those at risk in the figures', () => {
    const epic = (key: string, status = todo) => ({
      epic: issue(key, { type: 'Epic', status }),
      children: [],
      synced: true,
    });
    const page = projectSummary([], [epic('APP-1', done), epic('APP-2')]);
    expect(projectFigures(page, { atRisk: 1, now: 0 })).toBe(
      '0 open · 0 unassigned · 2 epics, 1 done · 1 at risk',
    );
  });

  it('names the oldest issue in progress, its key a link', () => {
    const now = Date.parse('2026-11-04T12:00:00Z');
    const doing = MockIssueStatus({
      name: 'In Progress',
      category: 'indeterminate',
    });
    const page = projectSummary(
      [
        issue('APP-7', { status: doing, createdAt: now - 3 * 86_400_000 }),
        issue('APP-3', { status: doing, createdAt: now - 4 * 86_400_000 }),
        issue('APP-1', { createdAt: now - 90 * 86_400_000 }),
      ],
      [],
    );
    expect(projectFigures(page, { now })).toBe(
      '3 open · 0 unassigned · oldest in progress APP-3 4d',
    );
  });
});

describe('releaseIssues', () => {
  const done = MockIssueStatus({ category: 'done' });
  const page = projectSummary(
    [
      MockEpicChild({ key: 'APP-2', fixVersions: ['2.16'], status: done }),
      MockEpicChild({ key: 'APP-3', fixVersions: ['2.17', '2.16'] }),
      MockEpicChild({ key: 'APP-4', fixVersions: ['2.17'] }),
      MockEpicChild({ key: 'APP-5', fixVersions: [] }),
    ],
    [],
  );
  const keys = (releases: string[]) =>
    releaseIssues(page, releases).map((issue) => issue.key);

  it('finds the issues the rail counts in a release, done ones too', () => {
    expect(page.releases.find((r) => r.name === '2.16')?.total).toBe(2);
    expect(keys(['2.16'])).toEqual(['APP-2', 'APP-3']);
    expect(keys(['2.16', '2.17'])).toEqual(['APP-2', 'APP-3', 'APP-4']);
  });

  it('reaches nothing without a release chosen', () => {
    expect(keys([])).toEqual([]);
  });
});

describe('pinned and hidden projects', () => {
  const all = ['NW', 'OPS', 'PAY', 'SHIP'].map((key) => ({ key }));
  const keys = (list: { key: string }[]) => list.map((p) => p.key);

  it('puts pinned ones first, in the order pinned, and sets hidden ones apart', () => {
    let arrangement = arrangementAfter(NO_ARRANGEMENT, 'SHIP', 'pin');
    arrangement = arrangementAfter(arrangement, 'OPS', 'pin');
    arrangement = arrangementAfter(arrangement, 'PAY', 'hide');
    const { shown, hidden } = arrangeProjects(all, arrangement);
    expect(keys(shown)).toEqual(['SHIP', 'OPS', 'NW']);
    expect(keys(hidden)).toEqual(['PAY']);
    expect(shownProjectKeys(['NW', 'PAY'], arrangement)).toEqual(['NW']);
  });

  it('unpins what it hides, and shows what it pins', () => {
    const pinned = arrangementAfter(NO_ARRANGEMENT, 'NW', 'pin');
    const hidden = arrangementAfter(pinned, 'NW', 'hide');
    expect(hidden).toEqual({ pinned: [], hidden: ['NW'] });
    expect(arrangementAfter(hidden, 'NW', 'pin')).toEqual({
      pinned: ['NW'],
      hidden: [],
    });
    expect(arrangementAfter(hidden, 'NW', 'show')).toEqual(NO_ARRANGEMENT);
    // Twice is once.
    expect(arrangementAfter(pinned, 'NW', 'pin')).toEqual(pinned);
  });
});

describe('arrangementWithHidden', () => {
  it('hides several at once, unpinning them, and shows them again', () => {
    const pinned = arrangementAfter(NO_ARRANGEMENT, 'SHIP', 'pin');
    const hidden = arrangementWithHidden(pinned, ['SHIP', 'OPS'], true);
    expect(hidden).toEqual({ pinned: [], hidden: ['SHIP', 'OPS'] });
    expect(arrangementWithHidden(hidden, ['OPS'], false)).toEqual({
      pinned: [],
      hidden: ['SHIP'],
    });
  });
});
