// Evidence on an issue's code (docs/plans/product-knowledge.md › 10): the
// work that changed the same files (an issue's Overlapping work), read from
// what Jira and git record, each with the evidence that makes it. Nothing is
// read from what text means. Pure: main, the knowledge worker, MCP and tests
// reach the same answer.

import type { Evidence } from '../evidence';
import type { IssueRef } from './api';
import { byCodeUnits } from './hash';
import { HUB_ISSUES, issueRef, type LinkIndex } from './links';

/** Most issues one issue's Overlapping work lists. */
const MAX_SAME_FILES = 20;
/**
 * A file more issues than this changed (translations, a shared types file)
 * is common: sharing only common files isn't overlapping work.
 */
export const COMMON_FILE_ISSUES = 8;

// ── From the link index ──────────────────────────────────────────────

type Commit = LinkIndex['commits'][number];
const fileKey = (commit: Commit, path: string) => `${commit.repo}|${path}`;
const pathOf = (at: string) => at.slice(at.indexOf('|') + 1);

/** Files `key`'s commits changed (`repo|path`), less those it shares with too many issues. */
function filesOf(
  index: LinkIndex,
  commits: readonly Commit[],
): Map<string, Commit[]> {
  const out = new Map<string, Commit[]>();
  for (const commit of commits) {
    for (const file of commit.files) {
      const at = fileKey(commit, file.path);
      const issues = index.issuesOfFile.get(at);
      if (issues && issues.size > HUB_ISSUES) continue;
      const list = out.get(at) ?? [];
      list.push(commit);
      out.set(at, list);
    }
  }
  return out;
}

/** `other`'s own commits (not ones naming `key` too) that changed one of `files`, by file. */
function sharedFiles(
  index: LinkIndex,
  other: string,
  key: string,
  files: ReadonlyMap<string, unknown>,
): Map<string, Commit[]> {
  const out = new Map<string, Commit[]>();
  for (const commit of index.commitsOf.get(other) ?? []) {
    if (commit.keys.includes(key)) continue;
    for (const file of commit.files) {
      const at = fileKey(commit, file.path);
      if (!files.has(at)) continue;
      const list = out.get(at) ?? [];
      list.push(commit);
      out.set(at, list);
    }
  }
  return out;
}

/** The issues whose commits changed any of `files`, but `key`. */
function issuesOfFiles(
  index: LinkIndex,
  key: string,
  files: ReadonlyMap<string, unknown>,
): Set<string> {
  const out = new Set<string>();
  for (const at of files.keys())
    for (const other of index.issuesOfFile.get(at) ?? [])
      if (other !== key) out.add(other);
  return out;
}

const isClosed = (index: LinkIndex, key: string) =>
  index.issues.get(key)?.status.category === 'done';

/** When an issue was last resolved, by its changelog: a resolution set, else a move to done. */
export function resolvedAt(index: LinkIndex, key: string): number | null {
  const entries = index.changelogs.get(key) ?? [];
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.field === 'resolution' && entry.to) return entry.at;
    if (
      entry.field === 'status' &&
      entry.to &&
      index.categories.get(entry.to.toLowerCase()) === 'done'
    )
      return entry.at;
  }
  return null;
}

/** How an issue shipped: in a release (by its date), else resolved. */
const shortSha = (sha: string) => sha.slice(0, 7);

/**
 * An issue in progress or closed whose own commits changed files this
 * issue's commits change.
 */
export interface SameFilesIssue {
  issue: IssueRef;
  /** The files both changed, as paths: the most specific first. */
  files: string[];
  /** How many issues changed each of `files` (same order): fewer, stronger. */
  fileIssues: number[];
  /**
   * How much the shared files say (0..): each counts by how few issues
   * changed it (an inverse document frequency), summed.
   */
  weight: number;
  /** When it was resolved, else its last commit's time. */
  at: number;
  evidence: Evidence;
}

/** The work that changed the same files as an issue's code. */
export interface SameFiles {
  /** The issue's commits, newest first (short SHAs). */
  commits: string[];
  /** In progress first, then closed; each newest first. */
  issues: SameFilesIssue[];
}

/** Worth listing beside it: being worked on, or done (what to retest). */
const sharesWork = (index: LinkIndex, key: string) => {
  const category = index.issues.get(key)?.status.category;
  return category === 'indeterminate' || category === 'done';
};

/**
 * The issues in progress or closed whose own commits changed files `key`'s
 * commits change: in progress first, then closed, each newest first
 * (resolved, else last committed); null when no commit names `key`.
 */
export function sameFiles(index: LinkIndex, key: string): SameFiles | null {
  const commits = index.commitsOf.get(key) ?? [];
  if (commits.length === 0) return null;
  const files = filesOf(index, commits);
  // Issues with commits: how rare a file's changes are is measured against them.
  const total = Math.max(2, index.commitsOf.size);
  const issuesOf = (at: string) =>
    Math.max(1, index.issuesOfFile.get(at)?.size ?? 1);
  const weightOf = (at: string) =>
    Math.max(0, Math.log(total / issuesOf(at)) / Math.log(total));
  const issues: SameFilesIssue[] = [];
  for (const other of issuesOfFiles(index, key, files)) {
    if (!sharesWork(index, other)) continue;
    const shared = sharedFiles(index, other, key, files);
    if (shared.size === 0) continue;
    // Only common files in common (translations, a types file): not overlap.
    const ranked = [...shared.keys()].sort(
      (a, b) => issuesOf(a) - issuesOf(b) || byCodeUnits(pathOf(a), pathOf(b)),
    );
    if (issuesOf(ranked[0]) > COMMON_FILE_ISSUES) continue;
    const paths = ranked.map(pathOf);
    const last = Math.max(
      ...[...shared.values()].flat().map((commit) => commit.at),
    );
    issues.push({
      issue: issueRef(index, other)!,
      files: paths,
      fileIssues: ranked.map(issuesOf),
      weight: ranked.reduce((sum, at) => sum + weightOf(at), 0),
      at: (isClosed(index, other) && resolvedAt(index, other)) || last,
      evidence: {
        text: `${other} changed ${paths.join(', ')}, which ${key}'s commits change too.`,
        keys: [other, key],
        files: paths,
      },
    });
  }
  const closedLast = (one: SameFilesIssue) =>
    one.issue.category === 'done' ? 1 : 0;
  return {
    commits: commits.map((commit) => shortSha(commit.sha)),
    // In progress first; then what shares the rarest files; then newest.
    issues: issues
      .sort(
        (a, b) =>
          closedLast(a) - closedLast(b) ||
          b.weight - a.weight ||
          b.at - a.at ||
          byCodeUnits(a.issue.key, b.issue.key),
      )
      .slice(0, MAX_SAME_FILES),
  };
}

/** What the issue's code shows as evidence: the work on the same files. */
export interface IssueEvidence {
  key: string;
  /** In progress and closed issues that changed the same files; null when no commit names it. */
  sameFiles: SameFiles | null;
}

/** An issue's evidence; null when the log doesn't hold it. */
export function issueEvidence(
  index: LinkIndex,
  key: string,
): IssueEvidence | null {
  if (!index.issues.has(key)) return null;
  return { key, sameFiles: sameFiles(index, key) };
}
