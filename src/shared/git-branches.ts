// Branches and merges, as git's refs prove them (docs/plans/git-status.md):
// which issue a branch is for, whether its work reached the default branch,
// and what changed between two reads of a repository's branches. Pure, so
// release readiness, rule conditions and the git watcher decide alike.
//
// Nothing is guessed from wording: a branch is an issue's when its name
// holds the key, or one of its own commits names it.

import type { Evidence } from './evidence';
import { issueKeysIn } from './issue-key';
import type { GitBranchRef, GitRefsContent } from './knowledge/types';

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

/** A default-branch commit, as merge detection reads it. */
export interface MainlineCommit {
  sha: string;
  /** Subject and body. */
  message: string;
  /** Committed (epoch ms). */
  at: number;
}

/**
 * How a branch's work reached the default branch:
 * - `ancestor`: its tip is on it, and a commit there names its issue (a
 *   branch just cut from the tip holds no work, so it isn't merged);
 * - `squash`: the default branch gained a commit naming its issue after its
 *   own first commit (a squash or rebase merge, `PAY-12 Fix (#42)`);
 * - `gone`: its upstream was deleted (the remote deletes a merged branch).
 */
export type MergedBy = 'ancestor' | 'squash' | 'gone';

/**
 * The keys a default-branch commit names, read once per commit: every
 * branch looks through the same commits, so reading them again for each
 * held main for seconds on a repository with hundreds of branches.
 */
const commitKeys = new WeakMap<MainlineCommit, string[]>();
const keysOf = (commit: MainlineCommit) => {
  let keys = commitKeys.get(commit);
  if (!keys) {
    keys = issueKeysIn(commit.message);
    commitKeys.set(commit, keys);
  }
  return keys;
};

/** Whether and how a branch is merged; null while its work is only on it. */
export function branchMerged(
  branch: GitBranchRef,
  mainline: readonly MainlineCommit[],
): MergedBy | null {
  const keys = branchKeys(branch.name);
  const names = (commit: MainlineCommit) =>
    keysOf(commit).some((key) => keys.includes(key)) ||
    commit.message.includes(branch.name);
  if (branch.merged) return mainline.some(names) ? 'ancestor' : null;
  if (branch.commits.length > 0) {
    const first = Math.min(...branch.commits.map((commit) => commit.at));
    if (keys.length > 0 && mainline.some((c) => c.at > first && names(c)))
      return 'squash';
  }
  return branch.gone && branch.commits.length > 0 ? 'gone' : null;
}

/** A branch with the issues it is for and whether it's merged. */
export interface IssueBranch {
  repo: string;
  /** The default branch's name, as the repository calls it. */
  base: string;
  branch: GitBranchRef;
  /** Keys its name holds. */
  named: string[];
  /** Its own commits that name each key, by key. */
  commitsFor: Map<string, string[]>;
  merged: MergedBy | null;
}

/**
 * Every branch of the repositories that is for an issue (by its name or
 * its own commits), with its merge state. `mainline` gives a repository's
 * default-branch commits (those naming keys are enough).
 */
export function issueBranches(
  refs: readonly GitRefsContent[],
  mainline: (repo: string) => readonly MainlineCommit[],
): IssueBranch[] {
  const found: IssueBranch[] = [];
  for (const repo of refs) {
    const commits = mainline(repo.repo);
    for (const branch of repo.branches) {
      if (isBaseBranch(branch.name)) continue;
      const commitsFor = new Map<string, string[]>();
      for (const commit of branch.commits)
        for (const key of issueKeysIn(commit.subject))
          commitsFor.set(key, [...(commitsFor.get(key) ?? []), commit.sha]);
      const named = branchKeys(branch.name);
      if (named.length === 0 && commitsFor.size === 0) continue;
      found.push({
        repo: repo.repo,
        base: repo.base,
        branch,
        named,
        commitsFor,
        merged: branchMerged(branch, commits),
      });
    }
  }
  return found;
}

/** The branches for one issue: named for it, or holding commits naming it. */
export const branchesFor = (key: string, branches: readonly IssueBranch[]) =>
  branches.filter(
    (entry) => entry.named.includes(key) || entry.commitsFor.has(key),
  );

/** An issue's commits on a branch: those naming it, else all of a branch named for it. */
const commitsOn = (key: string, entry: IssueBranch) =>
  entry.commitsFor.get(key) ??
  (entry.named.includes(key)
    ? entry.branch.commits.map((commit) => commit.sha)
    : []);

/** The unmerged branch holding an issue's work, with its commits; null: none. */
export function unmergedWork(
  key: string,
  branches: readonly IssueBranch[],
): { entry: IssueBranch; commits: string[] } | null {
  for (const entry of branchesFor(key, branches)) {
    if (entry.merged) continue;
    const commits = commitsOn(key, entry);
    if (commits.length > 0) return { entry, commits };
  }
  return null;
}

const short = (sha: string) => sha.slice(0, 7);
const commitWord = (n: number) => (n === 1 ? 'commit is' : `${n} commits are`);

/** `Its 3 commits are on nw-199-lock in relay-web, not merged to main.` */
export function unmergedText(work: { entry: IssueBranch; commits: string[] }) {
  const { entry, commits } = work;
  return `Its ${commitWord(commits.length)} on ${entry.branch.name} in ${entry.repo}, not merged to ${entry.base}.`;
}

/**
 * **Merged, not moved**: a branch named for the issue is merged to the
 * default branch while the issue is still in progress. Null otherwise.
 */
export function mergedNotMoved(
  issue: { key: string; status: { name: string; category: string } },
  branches: readonly IssueBranch[],
): Evidence | null {
  if (issue.status.category !== 'indeterminate') return null;
  const merged = branches.find(
    (entry) => entry.merged && entry.named.includes(issue.key),
  );
  if (!merged) return null;
  return {
    text: `Branch ${merged.branch.name} merged to ${merged.base} in ${merged.repo} · still ${issue.status.name}`,
    keys: [issue.key],
    commits: [short(merged.branch.sha)],
  };
}

/**
 * **Done, not merged**: the issue is done, but commits for it sit on a
 * branch that isn't merged. Null otherwise.
 */
export function doneNotMerged(
  issue: { key: string; status: { category: string } },
  branches: readonly IssueBranch[],
): Evidence | null {
  if (issue.status.category !== 'done') return null;
  const work = unmergedWork(issue.key, branches);
  if (!work) return null;
  return {
    text: `Done, but ${unmergedText(work).replace(/^Its/, 'its')}`,
    keys: [issue.key],
    commits: work.commits.map(short),
  };
}

// ── Reading a repository again (the git watcher) ──────────────────────

/** A branch as one read of a repository saw it. */
export interface BranchSnapshot {
  repo: string;
  name: string;
  sha: string;
  /** Whether it was merged then (`branchMerged`). */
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
