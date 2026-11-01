import { describe, expect, it } from 'vitest';
import { MockEpicChild } from '../../../test/mocks/issue-models.mock';
import {
  MockEpicProgress,
  MockEpicProgressBucket,
} from '../../../test/mocks/src/shared/epic.mock';
import { MockIssueStatus } from '../../../test/mocks/models.mock';
import type { EpicTimeline } from '../../../shared/epic-timeline';
import { EPIC_COLUMNS } from '../../../shared/workflow';
import {
  epicBurnupView,
  epicGroups,
  epicPaletteSelection,
  epicProgressView,
  epicSize,
  VIEW_MODE_COMMANDS,
} from '../epicShape';

const now = new Date(2026, 10, 1, 12).getTime();

describe('VIEW_MODE_COMMANDS', () => {
  it('runs a view command per mode', () => {
    expect(VIEW_MODE_COMMANDS.board).toBe('issues.showBoard');
  });
});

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

describe('epicProgressView', () => {
  const done = MockEpicProgressBucket({
    bucket: 'done',
    label: 'Done',
    amount: 5,
    tone: 'ok',
  });
  const todo = MockEpicProgressBucket({
    bucket: 'todo',
    label: 'To do',
    amount: 15,
  });
  const progress = MockEpicProgress({
    unit: 'points',
    total: 20,
    done: 0.25,
    buckets: [done, todo],
    legend: [done, todo],
  });

  it('gives done’s share', () => {
    const view = epicProgressView(progress);
    expect(view.percent).toBe('25%');
    expect(view.label).toBe('25% done');
  });

  it('leaves to do out of the bar: it’s the track', () => {
    expect(epicProgressView(progress).segments).toEqual([
      { key: 'done', tone: 'ok', fraction: 0.25 },
    ]);
  });

  it('names the unit once, on the first of the legend', () => {
    expect(epicProgressView(progress).legend.map((l) => l.label)).toEqual([
      'Done 5 pts',
      'To do 15',
    ]);
    expect(epicProgressView(progress).legend[1].tone).toBe('track');
  });
});

describe('epicGroups', () => {
  const status = MockIssueStatus({ name: 'To Do', category: 'new' });
  const child = MockEpicChild({ key: 'A-1', status });

  it('groups issues by the columns', () => {
    const groups = epicGroups([child], 'status', EPIC_COLUMNS, now);
    const titles = groups
      .filter((g) => g.issues.length > 0)
      .map((g) => g.title);
    expect(titles).toEqual(['To do']);
    expect(groups.flatMap((g) => g.issues.map((i) => i.issueKey))).toEqual([
      'A-1',
    ]);
  });
});

describe('epicPaletteSelection', () => {
  const epic = { key: 'E-1', type: 'Epic', summary: 'Payments' };

  it('offers the epic itself with nothing selected', () => {
    expect(epicPaletteSelection(epic, [])).toMatchObject({
      count: 1,
      key: 'E-1',
      issueKeys: ['E-1'],
      page: true,
    });
  });

  it('offers what is selected', () => {
    const picked = [
      { key: 'A-1', type: 'Bug', summary: 'One' },
      { key: 'A-2', type: 'Task', summary: 'Two' },
    ];
    const selection = epicPaletteSelection(epic, picked);
    expect(selection).toMatchObject({
      count: 2,
      key: 'A-1',
      issueKeys: ['A-1', 'A-2'],
    });
    expect(selection.page).toBeUndefined();
  });
});

describe('epicBurnupView', () => {
  const timeline: EpicTimeline = {
    unit: 'points',
    weeks: [{ day: '2026-10-26' }],
    today: 0.5,
    scope: [],
    done: [],
    projection: [],
    band: [],
    stops: [
      { x: 0, day: '2026-10-19', scope: 10, done: 2, scopeY: 1, doneY: 0.2 },
      { x: 0.5, day: '2026-11-01', scope: 10, done: 4, scopeY: 1, doneY: 0.4 },
      {
        x: 1,
        day: '2026-11-09',
        scope: 10,
        done: 12,
        scopeY: 1,
        doneY: 1,
        projected: true,
      },
    ],
    pace: { kind: 'done' },
    scopeNow: 10,
    doneNow: 4,
    bars: {},
  };
  const view = (over: Partial<EpicTimeline> = {}, inProgress = 0) =>
    epicBurnupView(
      { ...timeline, ...over },
      { whose: 'your', inProgress, now },
    );

  it('sums it up in its unit', () => {
    expect(view().summary).toBe('10 pts scope · 4 done');
    expect(view({}, 3).summary).toBe('10 pts scope · 4 done · 3 in progress');
    expect(view({ unit: 'issues', scopeNow: 1 }).summary).toBe(
      '1 issue scope · 4 done',
    );
    expect(view().label).toBe('Burn-up: 4 of 10 pts done');
  });

  it('titles the weeks, today, and what is ahead by whose pace', () => {
    const titles = view().stops.map((stop) => stop.title);
    expect(titles[0]).toMatch(/^Week of /);
    expect(titles[1]).toBe('Today');
    expect(titles[2]).toMatch(/at your pace$/);
  });

  it('never leaves less than nothing', () => {
    const left = view().stops[2].rows.find((row) => row.label === 'Left');
    expect(left?.value).toBe('0 pts');
  });

  it('marks the target, and hatches what is past it', () => {
    const target = { x: 0.8, day: '2026-11-14' };
    const planned = view({ target });
    expect(planned.markers.map((marker) => marker.key)).toEqual([
      'today',
      'target',
    ]);
    expect(planned.regions).toEqual([
      { key: 'late', from: 0.8, to: 1, tone: 'bad' },
    ]);
    expect(planned.legend.map((item) => item.key)).toContain('target');
  });

  it('hatches nothing with the target at the end, or none', () => {
    expect(view({ target: { x: 1, day: '2026-11-14' } }).regions).toEqual([]);
    expect(view().regions).toEqual([]);
  });

  it('lists Pace only with a line to show', () => {
    expect(view().legend.map((item) => item.key)).toEqual(['done', 'scope']);
    const projection = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ];
    expect(view({ projection }).legend.map((item) => item.key)).toContain(
      'pace',
    );
  });

  it('reads the pace', () => {
    expect(view().pace).toBe('All done');
    expect(view().paceDetail).toBeUndefined();
  });
});
