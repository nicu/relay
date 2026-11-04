import { describe, expect, it } from 'vitest';
import { passageStatus } from './status';
import type { Passage, Release, ReleaseIndex } from './types';

const release = (name: string, released: boolean): Release => ({
  id: `release:P/${name}`,
  project: 'P',
  name,
  date: null,
  released,
});

const releases = (shipsInReleases = true): ReleaseIndex => ({
  version: (_project, name) =>
    ({ '1.0': release('1.0', true), '2.0': release('2.0', false) })[name],
  ofCommit: (_repo, sha) => (sha === 'old' ? release('1.0', true) : undefined),
  releases: () => shipsInReleases,
});

const spec = (
  category: 'new' | 'indeterminate' | 'done',
  fixVersions: string[] = [],
  resolution: string | null = category === 'done' ? 'Done' : null,
): Pick<Passage, 'kind' | 'context'> => ({
  kind: 'spec',
  context: {
    issue: { key: 'P-1', category, resolution, fixVersions, project: 'P' },
  },
});

const commit = (
  sha: string,
  mainline = true,
): Pick<Passage, 'kind' | 'context'> => ({
  kind: 'commit',
  context: { commit: { repo: 'r', sha, mainline } },
});

describe('a passage’s status', () => {
  it.each([
    ['Done in a released version', spec('done', ['1.0']), 'shipped'],
    ['Done in an unreleased version', spec('done', ['2.0']), 'pending'],
    ['Done in no version', spec('done'), 'shipped'],
    ['in progress', spec('indeterminate', ['1.0']), 'planned'],
    ['to do', spec('new'), 'planned'],
    ["resolved Won't Do", spec('done', ['1.0'], "Won't Do"), 'rejected'],
    ['a duplicate', spec('done', [], 'Duplicate'), 'rejected'],
    ['a commit in a release', commit('old'), 'shipped'],
    ['a merged commit in no release yet', commit('new'), 'pending'],
    ['a commit off the main line', commit('old', false), 'planned'],
  ] as const)('%s', (_, passage, status) => {
    expect(passageStatus(passage, releases())).toBe(status);
  });

  it('ships a merged commit where the repository ships on merge', () => {
    expect(passageStatus(commit('new'), releases(false))).toBe('shipped');
  });

  it('reads a comment as discussion and docs as what runs', () => {
    expect(
      passageStatus(
        { kind: 'comment', context: spec('done', ['1.0']).context },
        releases(),
      ),
    ).toBe('discussed');
    expect(passageStatus({ kind: 'doc', context: {} }, releases())).toBe(
      'does',
    );
  });
});
