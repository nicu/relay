import { describe, expect, it } from 'vitest';
import { branchKeys, diffBranches } from './git-branches';

describe('branchKeys', () => {
  it('reads keys whatever the case or prefix', () => {
    expect(branchKeys('nw-210-vault')).toEqual(['NW-210']);
    expect(branchKeys('feature/PAY-12-retry')).toEqual(['PAY-12']);
    expect(branchKeys('main')).toEqual([]);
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
