// Branches (docs/plans/git-status.md): which issue a branch is for, and
// what changed between two reads of a repository's branches, for the git
// watcher. Nothing is guessed from wording: a branch is an issue's when its
// name holds the key.

import { issueKeysIn } from './issue-key';

/** Branches that collect everyone's work: never an issue's branch. */
export const BASE_BRANCHES = ['main', 'master', 'develop'];

export const isBaseBranch = (name: string) =>
  name === 'HEAD' || BASE_BRANCHES.includes(name);

/**
 * The issue keys a branch's name holds, whatever its case
 * (`nw-210-vault`, `feature/PAY-12-retry`): NW-210, PAY-12.
 */
export const branchKeys = (name: string): string[] =>
  issueKeysIn(name.toUpperCase());

// ── Reading a repository again (the git watcher) ──────────────────────

/** A branch as one read of a repository saw it. */
export interface BranchSnapshot {
  repo: string;
  name: string;
  sha: string;
  /** Whether it was merged then. */
  merged: boolean;
}

/** What changed for an issue between two reads: work started, or merged. */
export interface BranchEvent {
  type: 'branch' | 'merged';
  repo: string;
  branch: string;
  key: string;
}

/**
 * The events between two reads of the branches, each once: a new branch
 * naming a key is `branch` for each key; one that became merged is
 * `merged`. The first read (`before` null) is a baseline: nothing.
 */
export function diffBranches(
  before: readonly BranchSnapshot[] | null,
  after: readonly BranchSnapshot[],
): BranchEvent[] {
  if (!before) return [];
  const was = new Map(before.map((b) => [`${b.repo}\n${b.name}`, b]));
  const events: BranchEvent[] = [];
  for (const branch of after) {
    if (isBaseBranch(branch.name)) continue;
    const earlier = was.get(`${branch.repo}\n${branch.name}`);
    for (const key of branchKeys(branch.name)) {
      const at = { repo: branch.repo, branch: branch.name, key };
      if (!earlier) events.push({ type: 'branch', ...at });
      if (branch.merged && !earlier?.merged)
        events.push({ type: 'merged', ...at });
    }
  }
  return events;
}
