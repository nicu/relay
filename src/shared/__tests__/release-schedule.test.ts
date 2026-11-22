import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../test/mocks/models.mock';
import { filterChoices, filterIssues } from '../issue-filters';
import { releaseLanes, standingReleases } from '../release-lanes';
import {
  releaseKey,
  upcomingReleases,
  type UpcomingRelease,
} from '../release-readiness';
import {
  issueRelease,
  releaseDueText,
  releasePlaceholders,
  releaseWorkingDays,
  RELEASE_WHEN,
} from '../release-schedule';
import { groupIssues } from '../workflow';

// Wed 18 Nov 2026, noon; Mon–Fri worked, no days off.
const NOW = new Date(2026, 10, 18, 12).getTime();
const WEEK = { workingDays: [1, 2, 3, 4, 5], daysOff: [] };
const release = (
  name: string,
  date: string | null,
  projects = ['NW'],
): UpcomingRelease => ({ key: releaseKey(name), name, date, projects });

// Soonest first, undated last, as query `releases` gives them.
const LATE = release('4.1', '2026-11-13');
const NEXT = release('4.2', '2026-11-24', ['NW', 'SHIP']);
const LATER = release('4.3', '2026-12-24');
const UNDATED = release('5.0', null);
const RELEASES = [LATE, NEXT, LATER, UNDATED];
const LANES = releaseLanes(
  {
    NW: RELEASES.map(({ name, date }) => ({
      name,
      releaseDate: date ?? undefined,
    })),
  },
  {},
  '2026-11-18',
);
const SCHEDULE = { releases: RELEASES, now: NOW, calendar: WEEK };

const issue = (key: string, fixVersions: string[], projectKey = 'NW') =>
  MockIssue({ key, projectKey, fixVersions });

describe('issueRelease', () => {
  it('is the soonest upcoming of its versions, else its first by name', () => {
    expect(issueRelease(['4.3', '4.2'], RELEASES)?.name).toBe('4.2');
    // `v4.2.0` is 4.2, as Jira spells it in another project.
    expect(issueRelease(['v4.2.0'], RELEASES)?.upcoming).toBe(NEXT);
    expect(issueRelease(['3.9', '3.10'], RELEASES)).toEqual({
      key: '#3.9',
      name: '3.9',
    });
    expect(issueRelease([], RELEASES)).toBeUndefined();
  });
});

describe('releaseDueText', () => {
  it('says the day and how many working days are left, or late', () => {
    expect(releaseDueText(NEXT, NOW, WEEK)).toBe(
      'Tue 24 · 4 working days left',
    );
    expect(releaseDueText(LATE, NOW, WEEK)).toBe(
      'Fri 13 · 3 working days late',
    );
    expect(releaseDueText(release('4.2', '2026-11-18'), NOW, WEEK)).toBe(
      'Wed 18 · due today',
    );
    expect(releaseDueText(UNDATED, NOW, WEEK)).toBe('no release date');
  });
});

describe('grouped by Release', () => {
  it('late first, then by date, undated, released by name, none last', () => {
    const groups = groupIssues(
      [
        issue('A-1', ['4.3']),
        issue('A-2', ['3.9']),
        issue('A-3', []),
        issue('A-4', ['5.0']),
        issue('A-5', ['4.2', '4.3']),
        issue('A-6', ['4.1']),
      ],
      'release',
      undefined,
      [],
      SCHEDULE,
    );
    expect(
      groups.map((g) => [g.title, g.issues.map((i) => i.key), g.marker]),
    ).toEqual([
      // 4.1 is late, so it's the current one: the rest come next.
      ['4.1', ['A-6'], { kind: 'release', role: 'current', late: true }],
      ['4.2', ['A-5'], { kind: 'release', role: 'next', late: false }],
      ['4.3', ['A-1'], { kind: 'release', role: 'next', late: false }],
      ['5.0', ['A-4'], { kind: 'release', role: 'next', late: false }],
      ['3.9', ['A-2'], { kind: 'release', role: 'recent', late: false }],
      ['No release', ['A-3'], { kind: 'dot', tone: 'muted' }],
    ]);
    expect(groups.map((g) => g.detail)).toEqual([
      'Fri 13 · 3 working days late',
      'Tue 24 · 4 working days left',
      'Thu 24 Dec · 26 working days left',
      'no release date',
      'released',
      undefined,
    ]);
  });
});

describe('Release: Upcoming, Next release, Late', () => {
  const issues = [
    issue('NW-1', ['4.1']),
    issue('NW-2', ['4.2']),
    issue('NW-3', ['4.3']),
    issue('SHIP-1', ['v4.2.0'], 'SHIP'),
    issue('NW-4', []),
  ];
  const keys = (value: string) =>
    filterIssues(issues, { release: [value] }, NOW, {
      releases: RELEASES,
      lanes: LANES,
    }).map((i) => i.key);

  it('upcoming: unreleased and not late; late: its day gone', () => {
    expect(keys(RELEASE_WHEN.upcoming)).toEqual(['NW-2', 'NW-3', 'SHIP-1']);
    expect(keys(RELEASE_WHEN.late)).toEqual(['NW-1']);
  });

  it('next: each project’s lowest release from Current up, late or not', () => {
    // Northwind's next is the late 4.1; Shipping's is 4.2.
    expect(keys(RELEASE_WHEN.next)).toEqual(['NW-1', 'SHIP-1']);
  });

  it('offers them first, counted, only with the releases read', () => {
    const choices = filterChoices(issues, 'release', NOW, [], {
      releases: RELEASES,
      lanes: LANES,
    });
    expect(
      choices.slice(0, 3).map(({ label, count }) => [label, count]),
    ).toEqual([
      ['Upcoming', 3],
      ['Next release', 2],
      ['Late', 1],
    ]);
    expect(filterChoices(issues, 'release', NOW)[0].label).toBe('4.1');
  });
});

describe('Release: Next release follows semantic versions', () => {
  const version = (name: string, releaseDate?: string) => ({
    name,
    releaseDate,
  });
  const next = (
    open: Parameters<typeof releaseLanes>[0],
    released: Parameters<typeof releaseLanes>[1],
    issues: ReturnType<typeof issue>[],
  ) =>
    filterIssues(issues, { release: [RELEASE_WHEN.next] }, NOW, {
      releases: upcomingReleases(open),
      lanes: releaseLanes(open, released, '2026-11-18'),
    }).map((one) => one.key);

  it('is never an old one left unreleased, and is one per line', () => {
    const open = {
      DATA: [
        version('BE - 2.83.0', '2026-08-06'),
        version('BE - 3.8.3', '2026-11-17'),
        version('FE - 3.8.3', '2026-11-17'),
      ],
      BOOK: [version('BE - 2.9.2')],
      PAY: [version('BE - 3.10.0'), version('BE - 3.9.0', '2026-12-01')],
    };
    const issues = [
      issue('DATA-1', ['BE - 2.83.0'], 'DATA'),
      issue('DATA-2', ['BE - 3.8.3'], 'DATA'),
      issue('DATA-3', ['FE - 3.8.3'], 'DATA'),
      issue('BOOK-1', ['BE - 2.9.2'], 'BOOK'),
      issue('PAY-1', ['BE - 3.9.0'], 'PAY'),
      issue('PAY-2', ['BE - 3.10.0'], 'PAY'),
    ];
    expect(next(open, {}, issues)).toEqual(['DATA-2', 'DATA-3', 'PAY-1']);
  });

  it('moves on once the current one ships, not back to a stale one', () => {
    const open = {
      DATA: [version('BE - 3.8.0', '2026-11-06'), version('BE - 3.9.0')],
    };
    const released = { DATA: [version('BE - 3.8.3', '2026-11-17')] };
    const issues = [
      issue('DATA-1', ['BE - 3.8.0'], 'DATA'),
      issue('DATA-2', ['BE - 3.9.0'], 'DATA'),
    ];
    expect(next(open, released, issues)).toEqual(['DATA-2']);
    const stale = { DATA: [version('BE - 3.8.0', '2026-11-06')] };
    expect(next(stale, released, issues)).toEqual([]);
  });
});

describe('an issue’s release, with versions left unreleased', () => {
  // Sun 22 Nov 2026, as Jira has them.
  const now = new Date(2026, 10, 22, 12).getTime();
  const version = (name: string, releaseDate?: string) => ({
    name,
    releaseDate,
  });
  const releases = standingReleases(
    {
      STAYS: [
        version('BE - 2.85.0', '2026-08-20'),
        version('BE - 2.9.2'),
        version('BE - 3.7.9', '2026-11-25'),
        version('BE - 3.8.0', '2026-11-19'),
        version('BE - 3.8.3', '2026-11-20'),
      ],
    },
    { STAYS: [version('BE - 2.68.0', '2026-09-04')] },
    '2026-11-22',
  );
  const says = (...versions: string[]) =>
    releasePlaceholders(versions, releases, now, WEEK);
  const days = (...versions: string[]) => {
    const upcoming = issueRelease(versions, releases)?.upcoming;
    return upcoming ? releaseWorkingDays(upcoming, now, WEEK) : null;
  };

  it('is the Current one, not the one it superseded (STAYS-1639)', () => {
    expect(issueRelease(['BE - 3.8.0', 'BE - 3.8.3'], releases)?.name).toBe(
      'BE - 3.8.3',
    );
    expect(says('BE - 3.8.0', 'BE - 3.8.3')['release.when']).toBe(
      'Fri 20 · 1 working day late',
    );
  });

  it('counts nothing for one left behind alone (STAYS-1213)', () => {
    expect(days('BE - 2.85.0')).toBeNull();
    expect(says('BE - 2.85.0').release).toBe('BE - 2.85.0');
    expect(says('BE - 2.85.0')['release.when']).toMatch(
      /20.* · not marked released$/,
    );
  });

  it('is one left behind only with nothing else, then the highest', () => {
    expect(issueRelease(['BE - 2.85.0', 'BE - 2.68.0'], releases)).toEqual({
      key: 'BE - 2.68.0',
      name: 'BE - 2.68.0',
    });
    expect(
      issueRelease(['BE - 2.9.2', 'BE - 3.8.0', 'BE - 2.85.0'], releases)?.name,
    ).toBe('BE - 3.8.0');
  });

  it('still counts down a hotfix of an older one with its day to come', () => {
    expect(days('BE - 3.7.9')).toBeGreaterThan(0);
  });

  it('leaves nothing to count once the current one ships', () => {
    const after = standingReleases(
      { STAYS: [version('BE - 3.8.0', '2026-11-19')] },
      { STAYS: [version('BE - 3.8.3', '2026-11-20')] },
      '2026-11-22',
    );
    expect(releaseWorkingDays(after[0], now, WEEK)).toBeNull();
  });

  it('groups by it, those left behind after the upcoming ones', () => {
    const groups = groupIssues(
      [
        issue('STAYS-1213', ['BE - 2.85.0']),
        issue('STAYS-1639', ['BE - 3.8.0', 'BE - 3.8.3']),
      ],
      'release',
      undefined,
      [],
      { releases, now, calendar: WEEK },
    );
    expect(groups.map((g) => [g.title, g.issues.map((i) => i.key)])).toEqual([
      ['BE - 3.8.3', ['STAYS-1639']],
      ['BE - 2.85.0', ['STAYS-1213']],
    ]);
    expect(groups[1].marker).toEqual({ kind: 'dot', tone: 'muted' });
    expect(groups[1].detail).toMatch(/ · not marked released$/);
  });
});

describe('releaseWorkingDays', () => {
  it('counts down to 0 on the day, below once late', () => {
    expect(releaseWorkingDays(NEXT, NOW, WEEK)).toBe(4);
    expect(releaseWorkingDays(release('4.2', '2026-11-18'), NOW, WEEK)).toBe(0);
    expect(releaseWorkingDays(LATE, NOW, WEEK)).toBe(-3);
    expect(releaseWorkingDays(UNDATED, NOW, WEEK)).toBeNull();
  });
});

describe('releasePlaceholders', () => {
  it('names the soonest release and when; empty when not upcoming', () => {
    expect(releasePlaceholders(['4.3', '4.2'], RELEASES, NOW, WEEK)).toEqual({
      release: '4.2',
      'release.when': 'Tue 24 · 4 working days left',
    });
    expect(releasePlaceholders(['3.9'], RELEASES, NOW, WEEK)).toEqual({
      release: '3.9',
      'release.when': '',
    });
  });
});
