import { describe, expect, it } from 'vitest';
import { day, logBuilder } from '../../test/knowledge/log';
import type { JiraIssueContent } from './types';
import { issueEvidence, sameFiles } from './evidence';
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

describe('the work that changed the same files', () => {
  it('lists the closed issues sharing its files, newest first', () => {
    const work = sameFiles(refunds(), 'NW-238')!;
    expect(work.commits).toEqual(['c3']);
    // NW-212's last commit (Nov 2) is newer than NW-188's resolution (Oct 3).
    expect(work.issues.map((one) => [one.issue.key, one.files])).toEqual([
      ['NW-212', ['refunds/round.ts']],
      ['NW-188', ['refunds/ledger.ts']],
    ]);
    expect(work.issues[1].evidence.text).toBe(
      "NW-188 changed refunds/ledger.ts, which NW-238's commits change too.",
    );
  });

  it('lists the work in progress first, and none not started', () => {
    // NW-238 is in progress and changes refunds/ledger.ts, as NW-188 did.
    const work = sameFiles(refunds(), 'NW-188')!;
    expect(
      work.issues.map((one) => [one.issue.key, one.issue.category]),
    ).toEqual([['NW-238', 'indeterminate']]);
    const todo = refunds({
      bug: { status: { name: 'To Do', category: 'new' } },
    });
    expect(sameFiles(todo, 'NW-188')?.issues).toEqual([]);
  });

  it('is nothing without commits', () => {
    const index = refunds();
    index.commitsOf.delete('NW-238');
    expect(sameFiles(index, 'NW-238')).toBeNull();
  });

  it('is the issue’s Overlapping work, for its tab', () => {
    const evidence = issueEvidence(refunds(), 'NW-238')!;
    expect(evidence.sameFiles?.issues).toHaveLength(2);
    expect(issueEvidence(refunds(), 'NW-999')).toBeNull();
  });
});
