import { describe, expect, it } from 'vitest';
import { day, logBuilder } from '../../test/knowledge/log';
import type { JiraIssueContent } from './types';
import {
  closedWork,
  isTestPath,
  issueEvidence,
  movesToTesting,
  noTestsAsk,
  possibleRegressions,
  qaComment,
  regressionLink,
  retestList,
  testChanges,
} from './evidence';
import { buildLinkIndex } from './links';

const DONE = { name: 'Done', category: 'done' as const };

/**
 * Refunds: NW-212 tidied the ledger's rounding and shipped in 2.4.0 on Nov 9;
 * NW-238, a Ledger bug, was created a day later and its fix changes the
 * same file. NW-188 (closed, another component) changed it too.
 */
function refunds(
  options: {
    bug?: Partial<JiraIssueContent>;
    cause?: Partial<JiraIssueContent>;
    released?: string;
    bugFiles?: string[];
  } = {},
) {
  const k = logBuilder();
  k.version('NW', '2.4.0', options.released ?? '2026-11-09', true);
  k.issue({
    key: 'NW-212',
    summary: 'Tidy refund ledger rounding',
    components: ['Ledger'],
    fixVersions: ['2.4.0'],
    status: DONE,
    ...options.cause,
  });
  k.issue({
    key: 'NW-188',
    summary: 'Partial refunds time out',
    components: ['Payments'],
    status: DONE,
  });
  k.issue({
    key: 'NW-238',
    summary: 'Refund total is one cent short',
    issueType: 'Bug',
    components: ['Ledger'],
    status: { name: 'In Progress', category: 'indeterminate' },
    ...options.bug,
  });
  const commit = (sha: string, subject: string, at: string, files: string[]) =>
    k.commit(
      {
        repo: 'web',
        sha,
        subject,
        files: files.map((path) => ({ path, change: 'M' as const })),
      },
      day(at),
    );
  commit('a1', 'NW-188 Time out partial refunds later', '2026-10-01', [
    'refunds/ledger.ts',
  ]);
  commit('b2', 'NW-212 Round in one place', '2026-11-02', ['refunds/round.ts']);
  commit(
    'c3',
    'NW-238 Round on the refund total',
    '2026-11-12',
    options.bugFiles ?? ['refunds/round.ts', 'refunds/ledger.ts'],
  );
  k.changelog('NW-188', [
    {
      id: '1',
      at: day('2026-10-03'),
      author: null,
      field: 'resolution',
      from: null,
      to: 'Done',
    },
  ]);
  return buildLinkIndex(k.build());
}

const CREATED = day('2026-11-10');

describe('test paths', () => {
  it('knows tests by name and by folder', () => {
    expect(isTestPath('src/refunds/round.test.ts')).toBe(true);
    expect(isTestPath('src/refunds/round.spec.tsx')).toBe(true);
    expect(isTestPath('src/__tests__/round.ts')).toBe(true);
    expect(isTestPath('e2e/flows/refunds.ts')).toBe(true);
    expect(isTestPath('packages/api/test/round.go')).toBe(true);
    expect(isTestPath('src/refunds/round.ts')).toBe(false);
    expect(isTestPath('src/testing/round.ts')).toBe(false);
    expect(isTestPath('docs/latest.md')).toBe(false);
  });

  it('asks before a move to testing when the commits changed no test', () => {
    const none = testChanges([{ path: 'refunds/round.ts' }], 4);
    expect(
      noTestsAsk('NW-238', none, { name: 'QA', category: 'indeterminate' }),
    ).toMatchObject({
      commits: 4,
      evidence: {
        text: 'Its 4 commits changed no test files (*.test.*, *.spec.*, __tests__/, e2e/, test/).',
        keys: ['NW-238'],
      },
    });
    expect(noTestsAsk('NW-238', none, DONE)).not.toBeNull();
    // Not into testing, a test changed, or no commits: nothing to ask.
    expect(
      noTestsAsk('NW-238', none, {
        name: 'In Review',
        category: 'indeterminate',
      }),
    ).toBeNull();
    const tested = testChanges(
      [{ path: 'refunds/round.ts' }, { path: 'refunds/round.test.ts' }],
      2,
    );
    expect(tested.testFiles).toEqual(['refunds/round.test.ts']);
    expect(noTestsAsk('NW-238', tested, DONE)).toBeNull();
    expect(noTestsAsk('NW-238', null, DONE)).toBeNull();
  });

  it('counts QA, testing and verification statuses, and done', () => {
    expect(
      movesToTesting({ name: 'Ready for QA', category: 'indeterminate' }),
    ).toBe(true);
    expect(
      movesToTesting({ name: 'In Testing', category: 'indeterminate' }),
    ).toBe(true);
    expect(movesToTesting({ name: 'Closed', category: 'done' })).toBe(true);
    expect(
      movesToTesting({ name: 'In Progress', category: 'indeterminate' }),
    ).toBe(false);
  });
});

describe('possible regressions', () => {
  it('a closed issue of its component, the same files, shipped just before', () => {
    const [found, ...rest] = possibleRegressions(refunds(), 'NW-238', {
      createdAt: CREATED,
    });
    expect(rest).toEqual([]);
    expect(found).toMatchObject({
      cause: { key: 'NW-212', summary: 'Tidy refund ledger rounding' },
      components: ['Ledger'],
      files: ['refunds/round.ts'],
      shipped: { release: '2.4.0' },
      days: 1,
    });
    expect(found.evidence).toEqual({
      text: 'Same component (Ledger) and files: NW-212 changed refunds/round.ts. Shipped in 2.4.0 on 2026-11-09; NW-238 was created 1 day later.',
      keys: ['NW-212', 'NW-238'],
      commits: ['b2'],
      files: ['refunds/round.ts'],
    });
  });

  it('shows nothing on weak evidence', () => {
    const at = { createdAt: CREATED };
    // Another component: files alone aren't enough (NW-188 shares ledger.ts).
    expect(
      possibleRegressions(refunds(), 'NW-238', at).map((one) => one.cause.key),
    ).not.toContain('NW-188');
    // The component alone: no file shared.
    expect(
      possibleRegressions(
        refunds({ bugFiles: ['refunds/other.ts'] }),
        'NW-238',
        at,
      ),
    ).toEqual([]);
    // Shipped long before.
    expect(
      possibleRegressions(refunds({ released: '2026-08-01' }), 'NW-238', at),
    ).toEqual([]);
    // Shipped after the bug was reported.
    expect(
      possibleRegressions(refunds({ released: '2026-11-11' }), 'NW-238', at),
    ).toEqual([]);
    // Not a bug, not closed, or no creation date.
    expect(
      possibleRegressions(
        refunds({ bug: { issueType: 'Story' } }),
        'NW-238',
        at,
      ),
    ).toEqual([]);
    expect(
      possibleRegressions(
        refunds({
          cause: { status: { name: 'In QA', category: 'indeterminate' } },
        }),
        'NW-238',
        at,
      ),
    ).toEqual([]);
    expect(
      possibleRegressions(refunds(), 'NW-238', { createdAt: null }),
    ).toEqual([]);
  });

  it('leaves out what is linked or dismissed', () => {
    expect(
      possibleRegressions(refunds(), 'NW-238', {
        createdAt: CREATED,
        exclude: new Set(['NW-212']),
      }),
    ).toEqual([]);
  });

  it('dates an unreleased fix by its resolution', () => {
    const k = refunds({ cause: { fixVersions: [] } });
    // No release holds b2 and no fix version: nothing dates it.
    expect(possibleRegressions(k, 'NW-238', { createdAt: CREATED })).toEqual(
      [],
    );
    k.changelogs.set('NW-212', [
      {
        id: '7',
        at: day('2026-11-05'),
        author: null,
        field: 'resolution',
        from: null,
        to: 'Done',
      },
    ]);
    const [found] = possibleRegressions(k, 'NW-238', { createdAt: CREATED });
    expect(found.shipped.release).toBeNull();
    expect(found.evidence.text).toContain(
      'Resolved on 2026-11-05; NW-238 was created 5 days later.',
    );
  });
});

describe('closed work an issue may affect', () => {
  it('lists the closed issues sharing its files, newest first', () => {
    const work = closedWork(refunds(), 'NW-238')!;
    expect(work.commits).toEqual(['c3']);
    // NW-212's last commit (Nov 2) is newer than NW-188's resolution (Oct 3).
    expect(work.issues.map((one) => [one.issue.key, one.files])).toEqual([
      ['NW-212', ['refunds/round.ts']],
      ['NW-188', ['refunds/ledger.ts']],
    ]);
    expect(work.issues[1].evidence.text).toBe(
      "NW-188 changed refunds/ledger.ts, which NW-238's commits change too.",
    );
    expect(retestList(work)).toBe(
      'NW-212 Tidy refund ledger rounding\nNW-188 Partial refunds time out',
    );
    expect(qaComment('NW-238', work)).toBe(
      [
        "Please retest these closed issues: their commits changed the same files as NW-238's.",
        '',
        '- NW-212 Tidy refund ledger rounding (refunds/round.ts)',
        '- NW-188 Partial refunds time out (refunds/ledger.ts)',
      ].join('\n'),
    );
  });

  it('is nothing without commits', () => {
    expect(closedWork(refunds(), 'NW-188')?.issues).toEqual([]);
    const index = refunds();
    index.commitsOf.delete('NW-238');
    expect(closedWork(index, 'NW-238')).toBeNull();
  });

  it('is all of it at once, for the rail', () => {
    const evidence = issueEvidence(refunds(), 'NW-238', {
      createdAt: CREATED,
    })!;
    expect(evidence.regressions).toHaveLength(1);
    expect(evidence.closedWork?.issues).toHaveLength(2);
    expect(evidence.tests).toEqual({ commits: 1, files: 2, testFiles: [] });
    expect(
      issueEvidence(refunds(), 'NW-999', { createdAt: CREATED }),
    ).toBeNull();
  });
});

describe('the regression link', () => {
  it('is the site’s “is caused by”, else Relates', () => {
    const problem = {
      name: 'Problem/Incident',
      inward: 'is caused by',
      outward: 'causes',
    };
    const relates = {
      name: 'Relates',
      inward: 'relates to',
      outward: 'relates to',
    };
    expect(regressionLink([relates, problem])).toEqual({
      type: 'Problem/Incident',
      side: 'inward',
      label: 'Caused by',
    });
    expect(regressionLink([relates])).toMatchObject({ type: 'Relates' });
  });
});
