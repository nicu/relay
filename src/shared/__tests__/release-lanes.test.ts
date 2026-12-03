import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../test/mocks/models.mock';
import {
  laneDetail,
  laneOf,
  releaseLanes,
  releaseMarks,
  releasesByDay,
  releaseStanding,
  standingReleases,
  upcomingRole,
  withReleaseDates,
} from '../release-lanes';
import { releaseTimeline } from '../release-timeline';
import { releaseLine } from '../release-names';
import { upcomingReleases } from '../release-readiness';
import { groupIssues } from '../workflow';

// Wed 18 Nov 2026, noon; Mon–Fri worked, no days off.
const NOW = new Date(2026, 10, 18, 12).getTime();
const WEEK = { workingDays: [1, 2, 3, 4, 5], daysOff: [] };
const version = (name: string, releaseDate?: string) => ({
  name,
  ...(releaseDate && { releaseDate }),
});

// Northwind shipped 4.1 (Shipping its 4.0.1 long ago); 4.2 is current,
// spelled `v4.2.0` in Shipping; 4.3 next. One line: no name before them.
const TODAY = '2026-11-18';
const OPEN = {
  NW: [version('4.3', '2026-12-24'), version('4.2', '2026-11-24')],
  SHIP: [version('v4.2.0', '2026-11-26')],
};
const RELEASED = {
  NW: [version('4.1', '2026-11-13'), version('4.0', '2026-10-01')],
  SHIP: [version('4.0.1', '2026-09-01')],
};
const LANES = releaseLanes(OPEN, RELEASED, TODAY);

const roles = (lanes: ReturnType<typeof releaseLanes>) =>
  lanes.map(({ name, role }) => [name, role]);

describe('releaseLine', () => {
  it('is the name without its number', () => {
    expect(releaseLine('BE - 2.85.0')).toBe('BE');
    expect(releaseLine('FE - 2.87.1')).toBe('FE');
    expect(releaseLine('v4.2.0')).toBe('');
    expect(releaseLine('4.2')).toBe('');
  });
});

describe('releaseLanes', () => {
  it('is one shipped, current and next per line, across projects, in date order', () => {
    expect(
      LANES.map(({ name, role, date, projects }) => [
        name,
        role,
        date,
        projects,
      ]),
    ).toEqual([
      ['4.1', 'recent', '2026-11-13', ['NW']],
      ['4.2', 'current', '2026-11-24', ['NW', 'SHIP']],
      ['4.3', 'next', '2026-12-24', ['NW']],
    ]);
  });

  it('gives each line its own, however many projects carry it', () => {
    const lanes = releaseLanes(
      {
        PAY: [
          version('BE - 2.86.0', '2026-11-10'),
          version('BE - 2.88.0', '2026-11-26'),
          version('FE - 2.88.0', '2026-11-26'),
        ],
        STAYS: [
          version('BE - 2.50.0', '2025-10-30'),
          version('BE - 2.87.0', '2026-11-12'),
          version('FE - 2.89.0', '2026-12-10'),
        ],
      },
      {
        PAY: [version('BE - 2.85.0', '2026-11-04')],
        STAYS: [version('FE - 2.85.0', '2026-11-04')],
      },
      TODAY,
    );
    // BE: 2.50.0 is older than what shipped, 2.86.0 due before 2.87.0.
    expect(roles(lanes)).toEqual([
      ['BE - 2.85.0', 'recent'],
      ['FE - 2.85.0', 'recent'],
      ['BE - 2.87.0', 'current'],
      ['BE - 2.88.0', 'next'],
      ['FE - 2.88.0', 'current'],
      ['FE - 2.89.0', 'next'],
    ]);
  });

  it('counts a release shipped in any project as shipped', () => {
    const lanes = releaseLanes(
      { A: [version('2.1', '2026-11-10')], B: [version('2.2', '2026-11-30')] },
      { B: [version('2.1', '2026-11-10')] },
      TODAY,
    );
    expect(roles(lanes)).toEqual([
      ['2.1', 'recent'],
      ['2.2', 'current'],
    ]);
  });

  it('makes a late one current, the next coming after it, undated last', () => {
    const lanes = releaseLanes(
      { NW: [version('5.0'), version('4.2', '2026-11-10')] },
      {},
      TODAY,
    );
    expect(roles(lanes)).toEqual([
      ['4.2', 'current'],
      ['5.0', 'next'],
    ]);
  });

  it('makes every version above Current next, not only the lowest', () => {
    const lanes = releaseLanes(
      {
        CRUISE: [version('BE - 3.8.3', '2026-11-20'), version('BE - 3.8.5')],
        PAY: [version('BE - 3.8.4')],
      },
      {},
      TODAY,
    );
    expect(roles(lanes)).toEqual([
      ['BE - 3.8.3', 'current'],
      ['BE - 3.8.4', 'next'],
      ['BE - 3.8.5', 'next'],
    ]);
  });
});

describe('upcomingRole', () => {
  it('is the soonest of each line current, the rest next; a late one current', () => {
    const releases = upcomingReleases({
      PAY: [
        version('BE - 2.88.0', '2026-11-26'),
        version('BE - 2.89.0', '2026-12-10'),
        version('FE - 2.80.0', '2026-11-02'),
        version('FE - 2.88.0', '2026-11-26'),
      ],
    });
    expect(
      releases.map((release) => [
        release.name,
        upcomingRole(release, releases, NOW),
      ]),
    ).toEqual([
      ['FE - 2.80.0', { role: 'current', late: true }],
      ['BE - 2.88.0', { role: 'current', late: false }],
      ['FE - 2.88.0', { role: 'next', late: false }],
      ['BE - 2.89.0', { role: 'next', late: false }],
    ]);
  });
});

describe('undated versions left behind', () => {
  const open = {
    DATA: [version('BE - 3.8.3', '2026-11-17')],
    BOOK: [
      version('BE - 2.9.2'),
      version('BE - 3.5.0'),
      version('BE - 3.10.0'),
      version('ADMINUI - 2.77.0'),
    ],
  };
  const shipped = { PAY: [version('BE - 2.68.0', '2026-09-04')] };

  it('never makes a lower number Next: 2.9.2 isn’t after 3.8.3, 3.10.0 is', () => {
    expect(roles(releaseLanes(open, shipped, TODAY))).toEqual([
      ['BE - 2.68.0', 'recent'],
      ['BE - 3.8.3', 'current'],
      ['ADMINUI - 2.77.0', 'current'],
      ['BE - 3.10.0', 'next'],
    ]);
    expect(
      roles(
        releaseLanes(
          { ...open, BOOK: [version('BE - 2.9.2')] },
          shipped,
          TODAY,
        ),
      ),
    ).toEqual([
      ['BE - 2.68.0', 'recent'],
      ['BE - 3.8.3', 'current'],
    ]);
  });

  it('never makes one lower than what shipped Current', () => {
    const undated = { BOOK: [version('BE - 2.9.2'), version('BE - 2.70.0')] };
    expect(roles(releaseLanes(undated, shipped, TODAY))).toEqual([
      ['BE - 2.68.0', 'recent'],
      ['BE - 2.70.0', 'current'],
    ]);
    expect(
      roles(
        releaseLanes(
          { BOOK: [version('BE - 2.9.2')] },
          { PAY: [version('BE - 2.9.0'), version('BE - 2.10.0')] },
          TODAY,
        ),
      ),
    ).toEqual([['BE - 2.10.0', 'recent']]);
  });

  it('has no role in My work’s groups either', () => {
    const releases = upcomingReleases(open);
    const role = (name: string) =>
      upcomingRole(
        releases.find((release) => release.name === name)!,
        releases,
        NOW,
      );
    expect(role('BE - 2.9.2')).toEqual({ role: null, late: false });
    expect(role('BE - 3.5.0')).toEqual({ role: null, late: false });
    expect(role('BE - 3.10.0')).toEqual({ role: 'next', late: false });
    expect(role('ADMINUI - 2.77.0')).toEqual({ role: 'current', late: false });
  });
});

describe('semantic versions decide the order, days only what is due', () => {
  it('ships the highest version, whatever day it was given', () => {
    const lanes = releaseLanes(
      {},
      {
        A: [version('BE - 2.85.0', '2026-08-20')],
        B: [version('BE - 2.68.0', '2026-09-04')],
      },
      TODAY,
    );
    expect(roles(lanes)).toEqual([['BE - 2.85.0', 'recent']]);
  });

  it('follows the version, not the date: a lower one dated later isn’t Next', () => {
    const lanes = releaseLanes(
      {
        A: [
          version('BE - 3.8.3', '2026-11-17'),
          version('BE - 2.90.0', '2026-11-25'),
          version('BE - 3.10.0', '2026-12-01'),
          version('BE - 3.9.0', '2026-12-10'),
        ],
      },
      {},
      TODAY,
    );
    expect(roles(lanes)).toEqual([
      ['BE - 3.8.3', 'current'],
      ['BE - 3.10.0', 'next'],
      ['BE - 3.9.0', 'next'],
    ]);
  });

  it('counts a higher version dated before what shipped', () => {
    const lanes = releaseLanes(
      { A: [version('BE - 2.85.0', '2026-08-20')] },
      { B: [version('BE - 2.68.0', '2026-09-04')] },
      TODAY,
    );
    expect(roles(lanes)).toEqual([
      ['BE - 2.85.0', 'current'],
      ['BE - 2.68.0', 'recent'],
    ]);
  });

  it('puts a pre-release before its release', () => {
    const lanes = releaseLanes(
      { A: [version('BE - 3.9.0'), version('BE - 3.9.0-rc.1')] },
      {},
      TODAY,
    );
    expect(new Map(roles(lanes) as [string, string][])).toEqual(
      new Map([
        ['BE - 3.9.0-rc.1', 'current'],
        ['BE - 3.9.0', 'next'],
      ]),
    );
  });

  it('has one Current per line, those under it not marked, never late', () => {
    const releases = upcomingReleases({
      A: [
        version('BE - 2.85.0', '2026-08-20'),
        version('BE - 3.8.3', '2026-11-17'),
      ],
    });
    expect(releases.map((one) => upcomingRole(one, releases, NOW))).toEqual([
      { role: null, late: false },
      { role: 'current', late: true },
    ]);
    const days = releasesByDay(releaseMarks([], releases.slice(0, 1), NOW));
    expect(days['2026-08-20'][0].title).toBe(
      'BE - 2.85.0 · Not marked released · A',
    );
  });
});

describe('roles once the current one ships', () => {
  const open = {
    A: [
      version('BE - 3.8.0', '2026-11-06'),
      version('BE - 3.8.1', '2026-11-27'),
      version('BE - 3.9.0'),
    ],
  };
  const shipped = { A: [version('BE - 3.8.3', '2026-11-17')] };
  const lanes = releaseLanes(open, shipped, TODAY);
  const releases = standingReleases(open, shipped, TODAY);

  it('never makes one under what shipped current or next in My work', () => {
    const groups = groupIssues(
      releases.map(({ name }, index) =>
        MockIssue({ key: `A-${index}`, fixVersions: [name] }),
      ),
      'release',
      [],
      [],
      { releases, now: NOW, calendar: WEEK, known: lanes },
    );
    expect(groups[2].detail).toMatch(/ · not marked released$/);
    expect(groups.map((group) => [group.title, group.marker])).toEqual([
      ['BE - 3.8.1', { kind: 'dot', tone: 'muted' }],
      ['BE - 3.9.0', { kind: 'release', role: 'current', late: false }],
      ['BE - 3.8.0', { kind: 'dot', tone: 'muted' }],
    ]);
  });

  it('nor on the calendar', () => {
    const days = releasesByDay(releaseMarks(lanes, releases, NOW));
    expect(days['2026-11-06'][0].role).toBeNull();
    expect(days['2026-11-27'][0].role).toBeNull();
  });
});

describe('laneOf', () => {
  it('is the first of the page’s releases an issue is in, however spelled', () => {
    expect(laneOf(['4.3', 'v4.2.0'], LANES)?.name).toBe('4.2');
    expect(laneOf(['3.0'], LANES)).toBeUndefined();
  });
});

describe('laneDetail', () => {
  it('says what each is and when', () => {
    const [shipped, current] = LANES;
    expect(laneDetail(shipped, NOW, WEEK)).toMatch(/^Shipped · /);
    expect(laneDetail(current, NOW, WEEK)).toMatch(
      /^Current · .* · 4 working days left$/,
    );
  });
});

describe('groupIssues by release with lanes', () => {
  it('is a group per release in their order, empty ones too, with done/total', () => {
    const issue = (key: string, fixVersions: string[], done = false) =>
      MockIssue({
        key,
        fixVersions,
        status: {
          id: done ? '3' : '1',
          name: done ? 'Done' : 'To Do',
          category: done ? 'done' : 'new',
        },
      });
    const groups = groupIssues(
      [
        issue('NW-1', ['4.1'], true),
        issue('NW-2', ['4.2']),
        issue('SHIP-3', ['v4.2.0'], true),
        issue('NW-4', ['9.9']),
      ],
      'release',
      [],
      [],
      { releases: [], now: NOW, calendar: WEEK, lanes: LANES },
    );
    expect(
      groups.map((group) => [group.title, group.issues.map((i) => i.key)]),
    ).toEqual([
      ['4.1', ['NW-1']],
      ['4.2', ['NW-2', 'SHIP-3']],
      ['4.3', []],
      ['No release', ['NW-4']],
    ]);
    expect(groups.map((group) => group.marker)).toEqual([
      { kind: 'release', role: 'recent', late: false },
      { kind: 'release', role: 'current', late: false },
      { kind: 'release', role: 'next', late: false },
      { kind: 'dot', tone: 'muted' },
    ]);
    expect(groups[1].detail).toMatch(/ · 1\/2 done$/);
    expect(groups[2].detail).toMatch(/^Next · /);
  });
});

describe('withReleaseDates and releasesByDay', () => {
  it('gives each issue its release’s day, and names each day a release ships', () => {
    const issues = [
      { key: 'NW-1', fixVersions: ['v4.2.0'] },
      { key: 'NW-2', fixVersions: ['9.9'] },
    ];
    expect(withReleaseDates(issues, LANES, [])).toEqual([
      { key: 'NW-1', fixVersions: ['v4.2.0'], releaseDate: '2026-11-24' },
      { key: 'NW-2', fixVersions: ['9.9'] },
    ]);
    // The page's three, and every other upcoming one, each on its day.
    const upcoming = upcomingReleases({
      NW: [version('4.3', '2026-12-24'), version('4.2', '2026-11-24')],
      PAY: [
        version('BE - 2.9.0', '2026-11-24'),
        version('BE - 2.8.0', '2026-11-10'),
      ],
    });
    const be = releaseLanes(
      { PAY: [version('BE - 2.8.5', '2026-11-18')] },
      {},
      TODAY,
    );
    const days = releasesByDay(releaseMarks([...LANES, ...be], upcoming, NOW));
    expect(
      Object.fromEntries(
        Object.entries(days).map(([day, marks]) => [
          day,
          marks.map(({ name, role, late }) => [name, role, late]),
        ]),
      ),
    ).toEqual({
      '2026-11-10': [['BE - 2.8.0', null, false]],
      '2026-11-13': [['4.1', 'recent', false]],
      '2026-11-18': [['BE - 2.8.5', 'current', false]],
      '2026-11-24': [
        ['4.2', 'current', false],
        ['BE - 2.9.0', 'next', false],
      ],
      '2026-12-24': [['4.3', 'next', false]],
    });
    expect(days['2026-11-24'][0].title).toBe('4.2 · Current · NW, SHIP');
  });
});

describe('releaseTimeline', () => {
  const issue = (
    key: string,
    fixVersions: string[],
    done: boolean,
    extra: { startDate?: string; dueDate?: string } = {},
  ) =>
    MockIssue({
      key,
      fixVersions,
      createdAt: new Date(2026, 10, 2, 9).getTime(),
      updatedAt: new Date(2026, 10, 12, 9).getTime(),
      status: {
        id: done ? '3' : '1',
        name: done ? 'Done' : 'To Do',
        category: done ? 'done' : 'new',
      },
      ...extra,
    });
  const timeline = releaseTimeline(
    LANES,
    [
      issue('NW-1', ['4.1'], true),
      issue('NW-2', ['4.2'], false),
      issue('NW-3', ['4.3'], false, {
        startDate: '2026-12-01',
        dueDate: '2026-12-10',
      }),
    ],
    { now: NOW, weekStartsOn: 1 },
  );
  const at = (day: string) => {
    const first = new Date(`${timeline.weeks[0].day}T00:00`).getTime();
    const end = first + timeline.weeks.length * 7 * 86_400_000;
    return (new Date(`${day}T00:00`).getTime() - first) / (end - first);
  };

  it('runs from the first start to past the last release, today on it', () => {
    expect(timeline.weeks[0].day).toBe('2026-11-02');
    expect(timeline.weeks.at(-1)?.day).toBe('2026-12-28');
    expect(timeline.today).toBeCloseTo(at('2026-11-18'));
  });

  it('draws each release from the one before it to its day, in its role’s colour', () => {
    const shipped = timeline.releases[LANES[0].key];
    const current = timeline.releases[LANES[1].key];
    const next = timeline.releases[LANES[2].key];
    // 4.1 has nothing before it: from its first issue's start.
    expect(shipped).toMatchObject({ tone: 'ok', done: 1, outline: false });
    expect(shipped.from).toBeCloseTo(at('2026-11-02'));
    expect(shipped.day).toBeCloseTo(at('2026-11-13'));
    expect(current).toMatchObject({ tone: 'info', done: 0 });
    expect(current.from).toBeCloseTo(at('2026-11-13'));
    expect(current.to).toBeCloseTo(at('2026-11-25'));
    expect(next).toMatchObject({ tone: 'muted' });
    expect(next.from).toBeCloseTo(at('2026-11-24'));
  });

  it('draws an open issue to its release’s day, else to its own dates', () => {
    expect(timeline.bars['NW-1'].to).toBeCloseTo(at('2026-11-13'));
    expect(timeline.bars['NW-2'].to).toBeCloseTo(at('2026-11-25'));
    expect(timeline.bars['NW-3'].from).toBeCloseTo(at('2026-12-01'));
    expect(timeline.bars['NW-3'].to).toBeCloseTo(at('2026-12-11'));
  });
});

describe('releaseStanding', () => {
  const releases = LANES.filter((lane) => !lane.released);
  const standing = (name: string) =>
    releaseStanding(name, releases, LANES, NOW)?.standing;

  it('places each release a filter offers: shipped, current, next', () => {
    expect(standing('4.1')).toBe('shipped');
    expect(standing('4.2')).toBe('current');
    expect(standing('4.3')).toBe('next');
    // Neither on the page nor unreleased: it shipped.
    expect(standing('3.0')).toBe('shipped');
  });

  it('counts one under its line’s Current as shipped, marked released or not', () => {
    // BE 3.9.0 is current (its day has come); 3.8.x came before it, never
    // marked released. A hotfix whose day is still ahead is to come.
    const open = {
      A: [
        version('BE - 3.8.0', '2026-11-06'),
        version('BE - 3.8.6'),
        version('BE - 3.8.7', '2026-11-30'),
        version('BE - 3.9.0', '2026-11-16'),
      ],
    };
    const lanes = releaseLanes(open, {}, TODAY);
    const releases = standingReleases(open, {}, TODAY);
    const of = (name: string) =>
      releaseStanding(name, releases, lanes, NOW)?.standing;
    expect(of('BE - 3.9.0')).toBe('current');
    expect(of('BE - 3.8.0')).toBe('shipped');
    expect(of('BE - 3.8.6')).toBe('shipped');
    expect(of('BE - 3.8.7')).toBe('next');
  });

  it('knows nothing before the releases load', () => {
    expect(releaseStanding('4.2', undefined, LANES, NOW)).toBeNull();
  });
});
