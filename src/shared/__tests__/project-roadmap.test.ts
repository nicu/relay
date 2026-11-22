import { describe, expect, it } from 'vitest';
import { DAY_MS, isoDate } from '../calendar';
import type { EpicChild, ProjectEpic } from '../data/queries';
import { MockEpicChild } from '../../test/mocks/issue-models.mock';
import { MockIssueStatus } from '../../test/mocks/models.mock';
import {
  epicsAtRisk,
  filterRoadmapEpics,
  projectRoadmap,
  roadmapGroups,
  roadmapLoose,
  roadmapTip,
} from '../project-roadmap';

const NOW = Date.parse('2026-11-04T12:00:00Z');
const day = (offset: number) => isoDate(new Date(NOW + offset * DAY_MS));

const done = MockIssueStatus({ name: 'Done', category: 'done' });
const doing = MockIssueStatus({
  name: 'In Progress',
  category: 'indeterminate',
});
const todo = MockIssueStatus({ name: 'To Do', category: 'new' });

const issue = (key: string, over: Partial<EpicChild> = {}) =>
  MockEpicChild({
    key,
    type: 'Story',
    status: todo,
    parent: undefined,
    points: undefined,
    startDate: undefined,
    dueDate: undefined,
    sprint: undefined,
    resolvedAt: undefined,
    createdAt: NOW - 40 * DAY_MS,
    fixVersions: [],
    ...over,
  });

/** Finished `days` ago. */
const finished = (key: string, days: number) =>
  issue(key, { status: done, resolvedAt: NOW - days * DAY_MS });

const epic = (
  key: string,
  children: EpicChild[],
  over: Partial<EpicChild> = {},
  synced = true,
): ProjectEpic => ({
  epic: issue(key, {
    type: 'Epic',
    status: doing,
    startDate: day(-30),
    dueDate: day(30),
    ...over,
  }),
  children,
  synced,
});

/** Three done in the last weeks, so the pace gives a date; `left` to go. */
const paced = (prefix: string, left: number) => [
  finished(`${prefix}-1`, 3),
  finished(`${prefix}-2`, 10),
  finished(`${prefix}-3`, 17),
  ...Array.from({ length: left }, (_, i) =>
    issue(`${prefix}-${i + 4}`, { status: doing }),
  ),
];

const roadmap = (epics: ProjectEpic[]) =>
  projectRoadmap(epics, { now: NOW, weekStartsOn: 1 });

describe('projectRoadmap', () => {
  it('sorts each epic into how it’s doing', () => {
    const map = roadmap([
      epic('A-1', paced('A', 1)),
      epic('B-1', paced('B', 30), { dueDate: day(7) }),
      epic('C-1', paced('C', 1), { startDate: undefined, dueDate: undefined }),
      epic('G-1', [finished('G-2', 40), issue('G-3', { status: doing })]),
      epic('E-1', [issue('E-2')]),
      epic('F-1', [finished('F-2', 2)], { status: done }),
    ]);
    expect(
      Object.fromEntries(
        Object.values(map.rows).map((row) => [row.key, row.group]),
      ),
    ).toEqual({
      'A-1': 'onTrack',
      'B-1': 'atRisk',
      'C-1': 'noDates',
      'G-1': 'thin',
      'E-1': 'notStarted',
      'F-1': 'done',
    });
  });

  it('says how many weeks past its target an epic looks to land', () => {
    const map = roadmap([epic('B-1', paced('B', 30), { dueDate: day(7) })]);
    const row = map.rows['B-1'];
    expect(row.weeksLate).toBeGreaterThan(0);
    expect(row.pace?.to).toBeGreaterThan(row.target?.x ?? 1);
    expect(epicsAtRisk(map).map((late) => late.key)).toEqual(['B-1']);
  });

  it('counts done by issues, not points', () => {
    const row = roadmap([
      epic('A-1', [
        finished('A-2', 3),
        issue('A-3', { status: doing, points: 8 }),
      ]),
    ]).rows['A-1'];
    expect([row.done, row.total]).toEqual([1, 2]);
  });

  it('runs an epic with no dates over its issues’ own', () => {
    const row = roadmap([
      epic(
        'C-1',
        [
          issue('C-2', {
            status: doing,
            startDate: day(-14),
            dueDate: day(14),
          }),
        ],
        { startDate: undefined, dueDate: undefined },
      ),
    ]).rows['C-1'];
    expect(row.fromIssues).toBe(true);
    expect(row.target).toBeUndefined();
    expect(row.to).toBeGreaterThan(row.from);
  });

  it('leaves epics whose issues never came for skeleton rows, last', () => {
    const epics = [epic('A-1', paced('A', 1)), epic('S-1', [], {}, false)];
    const map = roadmap(epics);
    expect(map.syncing).toEqual(['S-1']);
    expect(map.rows['S-1']).toBeUndefined();
    expect(
      roadmapGroups(
        epics.map((entry) => entry.epic),
        map,
      ).map((group) => group.title),
    ).toEqual(['On track', 'Syncing']);
  });
});

describe('roadmapTip', () => {
  it('reads what the capsule rests on and where the pace leads', () => {
    const map = roadmap([epic('B-1', paced('B', 30), { dueDate: day(7) })]);
    expect(roadmapTip(map.rows['B-1'], NOW)).toMatch(
      /^Done 3 · Scope 33 · Left 30 · Target .+ · At this pace /,
    );
  });

  it('says when too little was done to give a date', () => {
    const map = roadmap([
      epic('G-1', [finished('G-2', 40), issue('G-3', { status: doing })]),
    ]);
    expect(roadmapTip(map.rows['G-1'], NOW)).toContain(
      'Too little done in the last 4 weeks to project a date',
    );
  });
});

describe('filterRoadmapEpics', () => {
  const mine = (key: string, over: Partial<EpicChild> = {}) =>
    issue(key, { assigneeId: 'me', ...over });

  it('keeps the epics holding issues the filters let through, with only those', () => {
    const epics = [
      // Unassigned epic, one issue of mine: kept, counting that one.
      epic('A-1', [mine('A-2'), issue('A-3'), issue('A-4')]),
      // My epic, nobody's issues: its own assignee doesn't decide.
      epic('B-1', [issue('B-2')], { assigneeId: 'me' }),
      epic('C-1', [issue('C-2', { assigneeId: 'someone' })]),
    ];
    const kept = filterRoadmapEpics(epics, { assignee: ['me'] }, NOW);
    expect(kept.map((entry) => entry.epic.key)).toEqual(['A-1']);
    expect(kept[0].children.map((child) => child.key)).toEqual(['A-2']);
    expect(roadmap([...kept]).rows['A-1']).toMatchObject({
      done: 0,
      total: 1,
    });
  });

  it('keeps epics still syncing, and every epic with no filter on', () => {
    const syncing = epic('S-1', [], {}, false);
    const other = epic('C-1', [issue('C-2')]);
    expect(
      filterRoadmapEpics([syncing, other], { assignee: ['me'] }, NOW),
    ).toEqual([syncing]);
    const all = [syncing, other];
    expect(filterRoadmapEpics(all, { status: [] }, NOW)).toBe(all);
  });
});

describe('issues on the Roadmap', () => {
  const opts = { now: NOW, weekStartsOn: 1 };

  it('gives every issue its own bar on the epics’ weeks, those in none too', () => {
    const inEpic = issue('A-2', { startDate: day(-10), dueDate: day(5) });
    const alone = issue('A-9', {
      status: doing,
      startDate: day(40),
      dueDate: day(50),
    });
    const roadmap = projectRoadmap([epic('A-1', [inEpic])], {
      ...opts,
      loose: [alone],
    });
    const bar = roadmap.bars['A-2'];
    expect(bar.from).toBeLessThan(roadmap.today);
    expect(bar.to).toBeGreaterThan(roadmap.today);
    // The axis reaches the loose issue past the epic's own target.
    const late = roadmap.bars['A-9'];
    expect(late.from).toBeGreaterThan(roadmap.rows['A-1'].to);
    expect(late.to).toBeLessThanOrEqual(1);
    expect(late.tone).not.toBe(bar.tone);
  });

  it('No epic: issues in none of the page’s epics, epics themselves left out, as filtered', () => {
    const epics = [
      epic('A-1', [issue('A-2', { epic: { key: 'A-1', summary: 'One' } })]),
    ];
    const issues = [
      issue('A-2', { epic: { key: 'A-1', summary: 'One' } }),
      issue('A-3', { epic: undefined }),
      issue('A-4', { epic: { key: 'B-1', summary: 'Elsewhere' } }),
      issue('A-5', { type: 'Epic', epic: undefined }),
      issue('A-6', { epic: undefined, status: done }),
    ];
    const keys = (filters = {}) =>
      roadmapLoose(issues, epics, filters, NOW).map((i) => i.key);
    expect(keys()).toEqual(['A-3', 'A-4', 'A-6']);
    expect(keys({ status: ['to do'] })).toEqual(['A-3', 'A-4']);
  });
});
