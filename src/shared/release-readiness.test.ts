import { describe, expect, it } from 'vitest';
import {
  nextRelease,
  readinessSummary,
  releaseAcross,
  releaseDaysLeft,
  releaseNames,
  upcomingReleases,
  releaseNotes,
  releaseNotesText,
  releaseReadiness,
  reopenTarget,
  sameRelease,
  type ReadinessInput,
  type ReadinessIssue,
} from './release-readiness';

// Saturday 14 Nov 2026, noon UTC.
const NOW = Date.parse('2026-11-14T12:00:00Z');
const WEEK = { workingDays: [1, 2, 3, 4, 5], daysOff: [] };

const TODO = { id: '1', name: 'To Do', category: 'new' as const };
const PROGRESS = {
  id: '3',
  name: 'In Progress',
  category: 'indeterminate' as const,
};
const DONE = { id: '4', name: 'Done', category: 'done' as const };

const issue = (
  key: string,
  status: ReadinessIssue['status'],
  fixVersions: string[],
  epic?: string,
): ReadinessIssue => ({
  key,
  summary: `${key} summary`,
  status,
  fixVersions,
  ...(epic && { epic: { key: epic, summary: `${epic} epic` } }),
});

const VERSIONS = [
  { name: '2.3.0', date: '2026-10-01', released: true },
  { name: '2.4.0', date: '2026-11-20', released: false },
  { name: '2.5.0', date: '2026-12-15', released: false },
];

const input = (over: Partial<ReadinessInput> = {}): ReadinessInput => ({
  project: 'PAY',
  release: '2.4.0',
  issues: [
    issue('PAY-1', DONE, ['2.4.0'], 'PAY-100'),
    issue('PAY-2', PROGRESS, ['2.4.0'], 'PAY-100'),
    issue('PAY-3', DONE, ['2.5.0']),
    issue('PAY-4', DONE, ['2.4.0']),
    issue('PAY-5', DONE, ['2.4.0']),
  ],
  versions: VERSIONS,
  ...over,
});

describe('sameRelease', () => {
  it('matches a release however it is written', () => {
    expect(sameRelease('4.2', 'v4.2.0')).toBe(true);
    expect(sameRelease('Release 2.4.0', '2.4.0')).toBe(true);
    expect(sameRelease('2.4.0', '2.4.1')).toBe(false);
    expect(sameRelease('Sprint 12', 'Sprint 12')).toBe(true);
  });
});

describe('nextRelease', () => {
  it('is the next unreleased version', () => {
    expect(nextRelease('2.4.0', VERSIONS)).toBe('2.5.0');
    expect(nextRelease('2.5.0', VERSIONS)).toBeNull();
  });

  it('is the lowest higher version of its own line, whatever the dates', () => {
    const open = (name: string, date: string | null = null) => ({
      name,
      date,
      released: false,
    });
    const listed = [
      open('BE - 3.8.3', '2026-11-20'),
      open('FE - 3.6.10', '2026-11-21'),
      open('BE - 2.42.0'),
      open('FE - 3.9.0', '2026-11-27'),
    ];
    expect(nextRelease('BE - 3.8.3', listed)).toBeNull();
    expect(
      nextRelease('BE - 3.8.3', [
        ...listed,
        open('BE - 3.10.0', '2026-12-01'),
        open('BE - 3.9.0'),
      ]),
    ).toBe('BE - 3.9.0');
  });

  it('goes by date for names without a version', () => {
    expect(
      nextRelease('November', [
        { name: 'November', date: '2026-11-30', released: false },
        { name: 'December', date: '2026-12-31', released: false },
      ]),
    ).toBe('December');
  });

  it('falls back to the numbers its issues carry', () => {
    expect(nextRelease('4.2', [], [{ fixVersions: ['4.10', '4.3'] }])).toBe(
      '4.3',
    );
  });
});

describe('releaseReadiness', () => {
  const readiness = releaseReadiness(input());

  it('has the version’s date and the release after it', () => {
    expect(readiness.date).toBe('2026-11-20');
    expect(readiness.next).toBe('2.5.0');
  });

  it('lists what is still open, and counts the done', () => {
    expect(readiness.open.map((row) => row.key)).toEqual(['PAY-2']);
    expect(readiness.open[0].evidence.text).toBe('In Progress');
    expect(readiness.done).toBe(3);
    expect(readiness.total).toBe(4);
    expect(readinessSummary(readiness)).toEqual(['3 done', '1 still open']);
  });
});

describe('releaseDaysLeft', () => {
  it('counts the working days before the release day', () => {
    expect(releaseDaysLeft('2026-11-20', NOW, WEEK)).toBe(4);
    expect(releaseDaysLeft(null, NOW, WEEK)).toBeNull();
  });
});

describe('releaseNotes', () => {
  const readiness = releaseReadiness(input());
  const groups = releaseNotes(readiness, input().issues, {
    'PAY-1': 'Partial refunds over €500 no longer time out',
  });

  it('groups the release by epic, those in none last, the open marked', () => {
    expect(groups.map((group) => group.title)).toEqual([
      'PAY-100 epic',
      'Other changes',
    ]);
    expect(groups[0].lines).toEqual([
      {
        key: 'PAY-1',
        text: 'Partial refunds over €500 no longer time out',
        edited: true,
      },
      { key: 'PAY-2', text: 'PAY-2 summary', edited: false, open: true },
    ]);
    expect(groups[1].lines.map((line) => line.key)).toEqual(['PAY-4', 'PAY-5']);
  });

  it('copies as Markdown', () => {
    expect(releaseNotesText('2.4.0', groups)).toBe(
      [
        '# 2.4.0',
        '',
        '## PAY-100 epic',
        '',
        '- Partial refunds over €500 no longer time out (PAY-1)',
        '- PAY-2 summary (PAY-2)',
        '',
        '## Other changes',
        '',
        '- PAY-4 summary (PAY-4)',
        '- PAY-5 summary (PAY-5)',
        '',
      ].join('\n'),
    );
  });
});

describe('reopenTarget', () => {
  it('goes back to In progress, else To do', () => {
    expect(reopenTarget([TODO, PROGRESS, DONE], DONE)).toEqual(PROGRESS);
    expect(reopenTarget([TODO, DONE], DONE)).toEqual(TODO);
    expect(reopenTarget([DONE], DONE)).toBeNull();
  });
});

describe('a release across projects', () => {
  it('goes by every name whose key is its own, once each', () => {
    expect(
      releaseNames('#4.2', ['v4.2.0', '4.2', '4.2', '4.3', 'Release 4.2.0']),
    ).toEqual(['4.2', 'Release 4.2.0', 'v4.2.0']);
    expect(releaseNames('BE - 3.8.0', ['BE - 3.8.0', 'FE - 3.8.0'])).toEqual([
      'BE - 3.8.0',
    ]);
  });

  it('reads each project with its own spelling and date, and the totals', () => {
    const across = releaseAcross({
      key: '#4.2',
      issues: [
        issue('NW-1', TODO, ['4.2']),
        issue('NW-2', DONE, ['4.2']),
        issue('PAY-3', PROGRESS, ['v4.2.0']),
        issue('PAY-4', DONE, ['4.3']),
      ],
      versions: (project) =>
        project === 'NW'
          ? [{ name: '4.2', date: '2026-11-20', released: false }]
          : [{ name: 'v4.2.0', date: '2026-11-24', released: false }],
    });
    expect(across.name).toBe('4.2');
    expect(across.projects.map((p) => [p.project, p.release, p.total])).toEqual(
      [
        ['NW', '4.2', 2],
        ['PAY', 'v4.2.0', 1],
      ],
    );
    expect(across).toMatchObject({
      open: 2,
      done: 1,
      total: 3,
      first: '2026-11-20',
      last: '2026-11-24',
    });
  });

  it('names a release with no issues by its key', () => {
    const across = releaseAcross({
      key: '#4.2',
      issues: [],
      versions: () => [],
    });
    expect(across).toMatchObject({ name: '4.2', total: 0, first: null });
  });
});

describe('upcoming releases', () => {
  it('merges each project’s versions by release, soonest first', () => {
    expect(
      upcomingReleases({
        NW: [
          { name: '4.2', releaseDate: '2026-11-24' },
          { name: '4.3', releaseDate: '2026-12-24' },
        ],
        SHIP: [
          { name: 'v4.2.0', releaseDate: '2026-11-26' },
          { name: 'Later' },
        ],
      }),
    ).toEqual([
      {
        key: '#4.2',
        name: '4.2',
        date: '2026-11-24',
        projects: ['NW', 'SHIP'],
      },
      { key: '#4.3', name: '4.3', date: '2026-12-24', projects: ['NW'] },
      { key: 'Later', name: 'Later', date: null, projects: ['SHIP'] },
    ]);
  });
});
