// Evidence on an issue's code (docs/plans/product-knowledge.md › 10): facts
// read from what Jira and git record, each with the evidence that makes it.
// - A possible regression: a bug whose commits changed files that an issue
//   of its component changed, closed and shipped shortly before the bug was
//   created.
// - Closed work it may affect: the closed issues whose commits changed the
//   files this issue's commits change, newest first.
// - No test changes: an issue's commits changed no test file.
// Nothing is read from what text means, and weak evidence gives nothing: a
// shared component alone, or files alone, is no regression. Pure: main, the
// knowledge worker, MCP and tests reach the same answer.

import type { Evidence } from '../evidence';
import type { IssueLinkType, LinkSide } from '../data/models';
import { relationChoices } from '../issue-relations';
import { defaultMentionLink } from '../mentions';
import { issueTypeKind } from '../workflow';
import type { IssueRef } from './api';
import { byCodeUnits } from './hash';
import { HUB_ISSUES, issueRef, type LinkIndex } from './links';
import type { StatusCategory } from './types';

const DAY = 86_400_000;

/** How long before a bug's creation an issue's shipping still counts. */
export const REGRESSION_DAYS = 30;

/** Most possible regressions one bug lists. */
const MAX_REGRESSIONS = 3;

/** Most closed issues one issue's code lists. */
const MAX_CLOSED = 20;

/**
 * Where tests live, by default: a file named like one (`*.test.*`,
 * `*.spec.*`), or anything in a test folder. A pattern ending in `/` is a
 * folder at any depth; any other matches the file's name, `*` any run of
 * characters but `/`.
 */
export const TEST_PATH_PATTERNS: readonly string[] = [
  '*.test.*',
  '*.spec.*',
  '__tests__/',
  'e2e/',
  'test/',
];

const escape = (text: string) => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

/** Whether a repository path is a test's, by `patterns`. */
export function isTestPath(
  path: string,
  patterns: readonly string[] = TEST_PATH_PATTERNS,
): boolean {
  const parts = path.split('/');
  const name = parts.at(-1) ?? '';
  const folders = parts.slice(0, -1);
  return patterns.some((pattern) => {
    if (pattern.endsWith('/')) return folders.includes(pattern.slice(0, -1));
    const glob = new RegExp(`^${escape(pattern).replace(/\*/g, '[^/]*')}$`);
    return glob.test(name);
  });
}

/** What an issue's commits changed, as tests go. */
export interface TestChanges {
  /** Its commits. */
  commits: number;
  /** The files they changed. */
  files: number;
  /** Those that are tests' (`isTestPath`). */
  testFiles: string[];
}

/** Test changes among `files`, changed by `commits` commits. */
export function testChanges(
  files: readonly { path: string }[],
  commits: number,
  patterns: readonly string[] = TEST_PATH_PATTERNS,
): TestChanges {
  return {
    commits,
    files: files.length,
    testFiles: files
      .map((file) => file.path)
      .filter((path) => isTestPath(path, patterns))
      .sort(byCodeUnits),
  };
}

/** A status that hands work to testing: QA by name, or done. */
export function movesToTesting(status: {
  name: string;
  category: StatusCategory;
}): boolean {
  return (
    status.category === 'done' ||
    /\b(?:qa|test(?:ing)?|verif(?:y|ication))\b/i.test(status.name)
  );
}

/** Why a move to testing waits: the issue's commits changed no test file. */
export interface NoTestsAsk {
  commits: number;
  patterns: string[];
  evidence: Evidence;
}

/**
 * What a move of `key` into `to` asks first, by its commits' test changes:
 * nothing unless it moves to testing (`movesToTesting`) and it has commits
 * that changed no test file.
 */
export function noTestsAsk(
  key: string,
  changes: TestChanges | null,
  to: { name: string; category: StatusCategory },
  patterns: readonly string[] = TEST_PATH_PATTERNS,
): NoTestsAsk | null {
  if (!changes || changes.commits === 0 || changes.testFiles.length > 0)
    return null;
  if (!movesToTesting(to)) return null;
  const commits =
    changes.commits === 1 ? 'Its commit' : `Its ${changes.commits} commits`;
  return {
    commits: changes.commits,
    patterns: [...patterns],
    evidence: {
      text: `${commits} changed no test files (${patterns.join(', ')}).`,
      keys: [key],
    },
  };
}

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
export interface Shipped {
  at: number;
  /** The release's name; null when only its resolution dates it. */
  release: string | null;
}

/**
 * When `key` shipped, as near before `before` as it did: the releases that
 * first hold its commits and its released fix versions, by date; with none
 * dated, when it was resolved. Null when nothing dates it before `before`.
 */
export function shippedBefore(
  index: LinkIndex,
  key: string,
  before: number,
): Shipped | null {
  const issue = index.issues.get(key);
  const releases = [
    ...(index.commitsOf.get(key) ?? []).map((commit) =>
      index.releases.ofCommit(commit.repo, commit.sha),
    ),
    ...(issue?.fixVersions ?? []).map((name) =>
      index.releases.find(name, { project: issue!.project }),
    ),
  ];
  let best: Shipped | null = null;
  for (const release of releases) {
    if (!release?.released) continue;
    const at = index.releases.timeOf(release);
    if (at === null || at > before) continue;
    if (!best || at > best.at) best = { at, release: release.name };
  }
  if (best) return best;
  const resolved = resolvedAt(index, key);
  return resolved !== null && resolved <= before
    ? { at: resolved, release: null }
    : null;
}

const shortSha = (sha: string) => sha.slice(0, 7);
const isoDay = (at: number) => new Date(at).toISOString().slice(0, 10);
const later = (days: number) =>
  days === 0
    ? 'the same day'
    : days === 1
      ? '1 day later'
      : `${days} days later`;
const lower = (names: readonly string[]) =>
  new Set(names.map((name) => name.toLowerCase()));

/** A closed issue a bug may be a regression of, and why. */
export interface PossibleRegression {
  cause: IssueRef;
  /** The components both have. */
  components: string[];
  /** The files both issues' commits changed, as paths. */
  files: string[];
  shipped: Shipped;
  /** Whole days from its shipping to the bug's creation. */
  days: number;
  evidence: Evidence;
}

/** What the log doesn't hold about a bug. */
export interface RegressionFacts {
  /** When the bug was created (epoch ms); null when not stored. */
  createdAt: number | null;
  /** Issues not to suggest: already linked to it, or dismissed (Not related). */
  exclude?: ReadonlySet<string>;
}

/**
 * The closed issues `key` (a bug) may be a regression of, strongest first:
 * each shares one of its components, its own commits changed files the
 * bug's commits change, and it shipped (`shippedBefore`) at most
 * `REGRESSION_DAYS` before the bug was created. Anything less is none.
 */
export function possibleRegressions(
  index: LinkIndex,
  key: string,
  facts: RegressionFacts,
): PossibleRegression[] {
  const bug = index.issues.get(key);
  const created = facts.createdAt;
  if (!bug || created === null || issueTypeKind(bug.issueType) !== 'bug')
    return [];
  if (bug.components.length === 0) return [];
  const files = filesOf(index, index.commitsOf.get(key) ?? []);
  if (files.size === 0) return [];
  const components = lower(bug.components);
  const out: PossibleRegression[] = [];
  for (const other of issuesOfFiles(index, key, files)) {
    if (facts.exclude?.has(other) || !isClosed(index, other)) continue;
    const issue = index.issues.get(other)!;
    const both = issue.components.filter((name) =>
      components.has(name.toLowerCase()),
    );
    if (both.length === 0) continue;
    const shared = sharedFiles(index, other, key, files);
    if (shared.size === 0) continue;
    const shipped = shippedBefore(index, other, created);
    if (!shipped || created - shipped.at > REGRESSION_DAYS * DAY) continue;
    const days = Math.floor((created - shipped.at) / DAY);
    const paths = [...shared.keys()].map(pathOf).sort(byCodeUnits);
    const commits = [
      ...new Set([...shared.values()].flat().map((one) => one.sha)),
    ];
    const when = shipped.release
      ? `Shipped in ${shipped.release} on ${isoDay(shipped.at)}`
      : `Resolved on ${isoDay(shipped.at)}`;
    out.push({
      cause: issueRef(index, other)!,
      components: both.sort(byCodeUnits),
      files: paths,
      shipped,
      days,
      evidence: {
        text: `Same component (${both.join(', ')}) and files: ${other} changed ${paths.join(', ')}. ${when}; ${key} was created ${later(days)}.`,
        keys: [other, key],
        commits: commits.map(shortSha),
        files: paths,
      },
    });
  }
  return out
    .sort(
      (a, b) =>
        b.files.length - a.files.length ||
        a.days - b.days ||
        byCodeUnits(a.cause.key, b.cause.key),
    )
    .slice(0, MAX_REGRESSIONS);
}

/** A closed issue whose commits changed files this issue's commits change. */
export interface ClosedWorkIssue {
  issue: IssueRef;
  /** The files both changed, as paths. */
  files: string[];
  /** When it was resolved, else its last commit's time. */
  at: number;
  evidence: Evidence;
}

/** The closed work an issue's code may affect. */
export interface ClosedWork {
  /** The issue's commits, newest first (short SHAs). */
  commits: string[];
  /** Newest first. */
  issues: ClosedWorkIssue[];
}

/**
 * The closed issues whose own commits changed files `key`'s commits change,
 * newest first (resolved, else last committed); null when no commit names
 * `key`.
 */
export function closedWork(index: LinkIndex, key: string): ClosedWork | null {
  const commits = index.commitsOf.get(key) ?? [];
  if (commits.length === 0) return null;
  const files = filesOf(index, commits);
  const issues: ClosedWorkIssue[] = [];
  for (const other of issuesOfFiles(index, key, files)) {
    if (!isClosed(index, other)) continue;
    const shared = sharedFiles(index, other, key, files);
    if (shared.size === 0) continue;
    const paths = [...shared.keys()].map(pathOf).sort(byCodeUnits);
    const last = Math.max(
      ...[...shared.values()].flat().map((commit) => commit.at),
    );
    issues.push({
      issue: issueRef(index, other)!,
      files: paths,
      at: resolvedAt(index, other) ?? last,
      evidence: {
        text: `${other} changed ${paths.join(', ')}, which ${key}'s commits change too.`,
        keys: [other, key],
        files: paths,
      },
    });
  }
  return {
    commits: commits.map((commit) => shortSha(commit.sha)),
    issues: issues
      .sort((a, b) => b.at - a.at || byCodeUnits(a.issue.key, b.issue.key))
      .slice(0, MAX_CLOSED),
  };
}

/** Everything the rail shows of an issue's code as evidence. */
export interface IssueEvidence {
  key: string;
  regressions: PossibleRegression[];
  /** Null when no commit names it. */
  closedWork: ClosedWork | null;
  /** Null when no commit names it. */
  tests: TestChanges | null;
}

/** An issue's evidence; null when the log doesn't hold it. */
export function issueEvidence(
  index: LinkIndex,
  key: string,
  facts: RegressionFacts,
): IssueEvidence | null {
  if (!index.issues.has(key)) return null;
  const commits = index.commitsOf.get(key) ?? [];
  const files = new Map<string, { path: string }>();
  for (const commit of commits)
    for (const file of commit.files)
      files.set(fileKey(commit, file.path), { path: file.path });
  return {
    key,
    regressions: possibleRegressions(index, key, facts),
    closedWork: closedWork(index, key),
    tests: commits.length
      ? testChanges([...files.values()], commits.length)
      : null,
  };
}

// ── What the actions say and do ──────────────────────────────────────

const issueLine = (one: ClosedWorkIssue) =>
  `${one.issue.key} ${one.issue.summary}`;

/** The retest list (Copy retest list): one closed issue a line, newest first. */
export function retestList(work: ClosedWork): string {
  return work.issues.map(issueLine).join('\n');
}

/** A comment asking QA to retest (Comment for QA…), as Markdown. */
export function qaComment(key: string, work: ClosedWork): string {
  const lines = work.issues.map(
    (one) => `- ${issueLine(one)} (${one.files.join(', ')})`,
  );
  return [
    `Please retest these closed issues: their commits changed the same files as ${key}'s.`,
    '',
    ...lines,
  ].join('\n');
}

/**
 * How a bug links to what it regresses, read from the bug: the site's
 * "is caused by" (Jira's Problem/Incident), else Relates.
 */
export function regressionLink(types: readonly IssueLinkType[]): {
  type: string;
  side: LinkSide;
  label: string;
} {
  const choice =
    relationChoices(types).find((one) => /^caused by$/i.test(one.label)) ??
    defaultMentionLink(types);
  return { type: choice.type.name, side: choice.side, label: choice.label };
}
