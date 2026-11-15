import { describe, expect, it } from 'vitest';
import type { GitRefsContent } from './knowledge/types';
import {
  issuesEvidence,
  nextRelease,
  readinessSummary,
  releaseDaysLeft,
  releaseIndex,
  releaseNotes,
  releaseNotesText,
  releaseReadiness,
  reopenTarget,
  sameRelease,
  type ReadinessCommit,
  type ReadinessInput,
  type ReadinessIssue,
} from './release-readiness';

const DAY = 86_400_000;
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

const commit = (
  sha: string,
  subject: string,
  at: number,
  firstTag: string | null = null,
): ReadinessCommit => ({
  repo: 'relay-web',
  sha: sha.padEnd(40, '0'),
  subject,
  body: '',
  at,
  firstTag,
});

const VERSIONS = [
  { name: '2.3.0', date: '2026-10-01', released: true },
  { name: '2.4.0', date: '2026-11-20', released: false },
  { name: '2.5.0', date: '2026-12-15', released: false },
];

const COMMITS = [
  commit('a1', 'PAY-1 Partial refunds', NOW - 9 * DAY),
  commit('a2', 'PAY-3 Round the ledger', NOW - 8 * DAY),
  commit('a3', 'PAY-2 Webhook signature', NOW - 3 * DAY),
];

/** relay-web: rc1 holds PAY-1 and PAY-3; PAY-4 is on an unmerged branch. */
const REFS: GitRefsContent[] = [
  {
    repo: 'relay-web',
    base: 'main',
    branches: [
      {
        name: 'pay-4-ledger-lock',
        remote: false,
        sha: 'f'.repeat(40),
        at: NOW - 2 * DAY,
        merged: false,
        gone: false,
        commits: [
          {
            sha: 'b1'.padEnd(40, '0'),
            subject: 'PAY-4 Release the lock',
            at: NOW - 2 * DAY,
            author: null,
          },
        ],
      },
    ],
    candidates: [
      {
        name: 'v2.4.0-rc1',
        release: '2.4.0',
        sha: COMMITS[1].sha,
        at: NOW - 7 * DAY,
        commits: [COMMITS[0].sha, COMMITS[1].sha],
      },
    ],
  },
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
  commits: COMMITS,
  refs: REFS,
  now: NOW,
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
  it('is the next unreleased version by date', () => {
    expect(nextRelease('2.4.0', VERSIONS)).toBe('2.5.0');
    expect(nextRelease('2.5.0', VERSIONS)).toBeNull();
  });

  it('falls back to the numbers its issues carry', () => {
    expect(nextRelease('4.2', [], [{ fixVersions: ['4.10', '4.3'] }])).toBe(
      '4.3',
    );
  });
});

describe('releaseReadiness', () => {
  const readiness = releaseReadiness(input());

  it('checks against the newest candidate while the release has no tag', () => {
    expect(readiness.tags).toEqual([{ repo: 'relay-web', name: 'v2.4.0-rc1' }]);
    expect(readiness.date).toBe('2026-11-20');
    expect(readiness.next).toBe('2.5.0');
  });

  it('lists what is still open, with its last commit', () => {
    expect(readiness.open.map((row) => row.key)).toEqual(['PAY-2']);
    expect(readiness.open[0].evidence.text).toBe(
      'In Progress · last commit 3 days ago',
    );
  });

  it('flags done work whose commits are on an unmerged branch, naming the branch', () => {
    expect(readiness.notInTag).toHaveLength(1);
    expect(readiness.notInTag[0]).toMatchObject({
      key: 'PAY-4',
      branch: { repo: 'relay-web', name: 'pay-4-ledger-lock' },
    });
    expect(readiness.notInTag[0].evidence.text).toBe(
      'Its commit is on pay-4-ledger-lock in relay-web, not merged to main.',
    );
  });

  it('flags a tag commit naming an issue of another release', () => {
    expect(readiness.notInRelease.map((row) => row.key)).toEqual(['PAY-3']);
    expect(readiness.notInRelease[0].evidence.text).toBe(
      'Commit a200000 “PAY-3 Round the ledger” is in v2.4.0-rc1; its release is 2.5.0.',
    );
  });

  it('counts the shipped and leaves out done work no commit names', () => {
    expect(readiness.inTag).toBe(1);
    expect(readiness.noCode).toBe(1);
    expect(readinessSummary(readiness)).toEqual([
      '1 done and in the tag',
      '1 still open',
      '1 done, not in the tag',
      '1 in the tag, not in the release',
      '1 done, no commit',
    ]);
  });

  it('uses the release tag once there is one', () => {
    const tagged = releaseReadiness(
      input({
        commits: [
          commit('a1', 'PAY-1 Partial refunds', NOW - 9 * DAY, 'v2.4.0'),
          COMMITS[1],
          COMMITS[2],
        ],
      }),
    );
    expect(tagged.tags).toEqual([{ repo: 'relay-web', name: 'v2.4.0' }]);
    expect(tagged.notInRelease).toEqual([]);
  });

  it('says nothing of tags when there is none', () => {
    const untagged = releaseReadiness(input({ refs: [] }));
    expect(untagged.tags).toEqual([]);
    expect(untagged.notInTag).toEqual([]);
    expect(untagged.notInRelease).toEqual([]);
    expect(untagged.open.map((row) => row.key)).toEqual(['PAY-2']);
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

  it('groups the release by epic, those in none last, with the tag’s strays flagged', () => {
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
      { key: 'PAY-2', text: 'PAY-2 summary', edited: false, flag: 'open' },
    ]);
    expect(groups[1].lines.map((line) => [line.key, line.flag])).toEqual([
      ['PAY-3', 'notInRelease'],
      ['PAY-4', 'notInTag'],
      ['PAY-5', undefined],
    ]);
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
        '- PAY-3 summary (PAY-3)',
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

describe('issuesEvidence', () => {
  it('flags each issue in its nearest release, with the working days left', () => {
    const found = issuesEvidence({
      issues: input().issues.map((one) => ({ ...one, projectKey: 'PAY' })),
      versions: new Map([['PAY', VERSIONS]]),
      commits: COMMITS,
      refs: REFS,
      now: NOW,
      calendar: WEEK,
    });
    expect(found.get('PAY-2')?.release).toMatchObject({
      name: '2.4.0',
      daysLeft: 4,
    });
    expect(found.get('PAY-4')?.doneNotMerged?.text).toContain(
      'pay-4-ledger-lock',
    );
    expect(found.get('PAY-5')).toBeUndefined();
  });

  it('answers the same from an index built once, as each rules run reads it', () => {
    const args = {
      issues: input().issues.map((one) => ({ ...one, projectKey: 'PAY' })),
      versions: new Map([['PAY', VERSIONS]]),
      commits: COMMITS,
      refs: REFS,
      now: NOW,
      calendar: WEEK,
    };
    const index = releaseIndex(COMMITS, REFS);
    expect(issuesEvidence({ ...args, index })).toEqual(issuesEvidence(args));
    expect(releaseReadiness({ ...input(), index })).toEqual(
      releaseReadiness(input()),
    );
  });
});

describe('on a big repository', () => {
  // Rules read this on main's thread after every sync (docs/data-layer.md ›
  // Load log): reading every commit again for each branch and each release
  // held the window for seconds. Far above what it takes, far below that.
  it('builds its index once, and each rules run reads it quickly', () => {
    const commits = Array.from({ length: 8000 }, (_, i) =>
      commit(`c${i}`, `PAY-${i % 2000} Change ${i}`, NOW - i * 60_000),
    );
    const branches = Array.from({ length: 600 }, (_, i) => ({
      name: `feature/pay-${5000 + i}-work`,
      remote: true,
      sha: `s${i}`.padEnd(40, '0'),
      at: NOW - i * 3_600_000,
      merged: i % 2 === 0,
      gone: false,
      commits:
        i % 2 === 0
          ? []
          : [
              {
                sha: `b${i}`.padEnd(40, '0'),
                subject: `PAY-${5000 + i} Work`,
                at: NOW - i * 3_600_000,
                author: null,
              },
            ],
    }));
    const refs: GitRefsContent[] = [
      { repo: 'relay-web', base: 'main', branches, candidates: [] },
    ];
    const versions = Array.from({ length: 8 }, (_, i) => ({
      name: `3.${i}.0`,
      date: `2026-12-${String(i + 1).padStart(2, '0')}`,
      released: false,
    }));
    const issues = Array.from({ length: 1000 }, (_, i) => ({
      ...issue(`PAY-${i}`, PROGRESS, [`3.${i % 8}.0`]),
      projectKey: 'PAY',
    }));
    const args = {
      issues,
      versions: new Map([['PAY', versions]]),
      commits,
      refs,
      now: NOW,
      calendar: WEEK,
    };

    let start = performance.now();
    const index = releaseIndex(commits, refs);
    expect(performance.now() - start).toBeLessThan(500);

    start = performance.now();
    issuesEvidence({ ...args, index });
    expect(performance.now() - start).toBeLessThan(250);
  });
});
