import { describe, expect, it } from 'vitest';
import { BUILT_IN_RULES } from '../builtins';
import { readsGit } from '../model';

describe('rules that read git', () => {
  it('are the release built-ins only, so rules skip release readiness for the rest', () => {
    expect(
      BUILT_IN_RULES.filter(readsGit)
        .map((rule) => rule.builtIn)
        .sort(),
    ).toEqual(['doneNotMerged', 'mergedNotMoved', 'releaseAtRisk']);
  });
});
