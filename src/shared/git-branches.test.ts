import { describe, expect, it } from 'vitest';
import {
  branchKeys,
  branchMerged,
  diffBranches,
  doneNotMerged,
  issueBranches,
  mergedNotMoved,
  type MainlineCommit,
} from './git-branches';
import type { GitBranchRef, GitRefsContent } from './knowledge/types';

const DAY = 86_400_000;

const branch = (
  over: Partial<GitBranchRef> & { name: string },
): GitBranchRef => ({
  remote: false,
  sha: 'b'.repeat(40),
  at: 10 * DAY,
  merged: false,
  gone: false,
  commits: [],
  ...over,
});

const commit = (message: string, at: number): MainlineCommit => ({
  sha: `${at}`.padEnd(40, '0'),
  message,
  at,
});

const own = (subject: string, at: number) => ({
  sha: `${subject.length}${at}`.padEnd(40, 'a'),
  subject,
  at,
  author: null,
});

const status = (
  category: 'new' | 'indeterminate' | 'done',
  name = 'In Progress',
) => ({
  id: name,
  name,
  category,
});

describe('branchKeys', () => {
  it('reads keys whatever the case or prefix', () => {
    expect(branchKeys('nw-210-vault')).toEqual(['NW-210']);
    expect(branchKeys('feature/PAY-12-retry')).toEqual(['PAY-12']);
    expect(branchKeys('main')).toEqual([]);
  });
});

describe('branchMerged', () => {
  it('is merged when its tip is on main and a commit there names its issue', () => {
    const merged = branch({ name: 'nw-210-vault', merged: true });
    expect(branchMerged(merged, [commit('NW-210 Vault', 5 * DAY)])).toBe(
      'ancestor',
    );
    // A branch just cut from main holds no work: not merged.
    expect(branchMerged(merged, [commit('NW-1 Other', 5 * DAY)])).toBeNull();
  });

  it('sees a squash merge: main gained a commit naming its issue after its first commit', () => {
    const squashed = branch({
      name: 'nw-210-vault',
      commits: [own('Vault', 3 * DAY)],
    });
    expect(
      branchMerged(squashed, [commit('NW-210 Vault (#42)', 4 * DAY)]),
    ).toBe('squash');
    expect(
      branchMerged(squashed, [commit('NW-210 Earlier work', 2 * DAY)]),
    ).toBeNull();
  });

  it('takes a gone upstream as merged once it holds work', () => {
    expect(
      branchMerged(
        branch({ name: 'x', gone: true, commits: [own('NW-1 a', DAY)] }),
        [],
      ),
    ).toBe('gone');
    expect(branchMerged(branch({ name: 'x', gone: true }), [])).toBeNull();
  });
});

const refs = (...branches: GitBranchRef[]): GitRefsContent[] => [
  { repo: 'northwind', base: 'main', branches, candidates: [] },
];

describe('mergedNotMoved and doneNotMerged', () => {
  const mainline = [commit('NW-210 Retry webhooks', 4 * DAY)];
  const branches = issueBranches(
    refs(
      branch({ name: 'nw-210-retries', merged: true }),
      branch({
        name: 'nw-199-lock',
        commits: [own('NW-199 Lock', 5 * DAY), own('NW-199 Test', 6 * DAY)],
      }),
    ),
    () => mainline,
  );

  it('flags a merged branch while its issue is in progress, with the branch as evidence', () => {
    const found = mergedNotMoved(
      { key: 'NW-210', status: status('indeterminate') },
      branches,
    );
    expect(found?.text).toBe(
      'Branch nw-210-retries merged to main in northwind · still In Progress',
    );
    expect(
      mergedNotMoved(
        { key: 'NW-210', status: status('done', 'Done') },
        branches,
      ),
    ).toBeNull();
  });

  it('flags a done issue whose commits sit on an unmerged branch', () => {
    const found = doneNotMerged(
      { key: 'NW-199', status: status('done', 'Done') },
      branches,
    );
    expect(found?.text).toBe(
      'Done, but its 2 commits are on nw-199-lock in northwind, not merged to main.',
    );
    expect(found?.commits).toHaveLength(2);
    expect(
      doneNotMerged(
        { key: 'NW-199', status: status('indeterminate') },
        branches,
      ),
    ).toBeNull();
  });
});

describe('diffBranches', () => {
  const snap = (name: string, merged = false) => ({
    repo: 'northwind',
    name,
    sha: 'a',
    merged,
  });

  it('emits nothing on the first read', () => {
    expect(diffBranches(null, [snap('nw-1-a')])).toEqual([]);
  });

  it('emits a branch once, and its merge once', () => {
    const first = [snap('nw-1-a')];
    const second = [snap('nw-1-a'), snap('nw-2-b')];
    expect(diffBranches(first, second)).toEqual([
      { type: 'branch', repo: 'northwind', branch: 'nw-2-b', key: 'NW-2' },
    ]);
    const merged = [snap('nw-1-a', true), snap('nw-2-b')];
    expect(diffBranches(second, merged)).toEqual([
      { type: 'merged', repo: 'northwind', branch: 'nw-1-a', key: 'NW-1' },
    ]);
    expect(diffBranches(merged, merged)).toEqual([]);
  });
});
