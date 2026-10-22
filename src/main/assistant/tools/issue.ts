// Finds an issue's work in the repository by its key: the branch named after
// it, the commits that mention it, and what they changed.

import type { IssueCode } from './index';
import { ignoredExcludes, SECRET_PATHSPECS } from './confine';
import { git, NO_DRIVERS, trim } from './run';

const MAX_COMMITS = 30;
const MAX_FILES = 200;
const MAX_DIFF = 60_000;
const BASES = ['main', 'master', 'develop'];

/** Diffs leave out lock files and minified code: big, and say nothing. */
const NOISE = [
  ':(exclude,glob)**/package-lock.json',
  ':(exclude,glob)**/yarn.lock',
  ':(exclude,glob)**/pnpm-lock.yaml',
  ':(exclude,glob)**/packages.lock.json',
  ':(exclude,glob)**/*.min.js',
  ':(exclude,glob)**/*.min.css',
  ...SECRET_PATHSPECS,
];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches the key on its own: PAY-77 but not PAY-776 or XPAY-77. */
function keyPattern(key: string) {
  return new RegExp(`(^|[^A-Za-z0-9])${escape(key)}(?![0-9])`, 'i');
}

async function branchFor(repo: string, key: RegExp, signal?: AbortSignal) {
  const refs = await git(
    repo,
    [
      'for-each-ref',
      '--sort=-committerdate',
      '--format=%(refname)',
      'refs/heads',
      'refs/remotes',
    ],
    signal,
  );
  if (!refs.ok) return undefined;
  const names = refs.stdout
    .split('\n')
    .filter((ref) => ref && !ref.endsWith('/HEAD'))
    .filter((ref) => key.test(ref.replace(/^refs\/(heads|remotes)\//, '')));
  // A local branch over its remote copy; the most recently touched first.
  const ref = names.find((name) => name.startsWith('refs/heads/')) ?? names[0];
  return ref?.replace(/^refs\/(heads|remotes)\//, '');
}

/** The base the branch was most likely cut from: the nearest of main, master, develop. */
async function baseFor(repo: string, branch: string) {
  const remotes = (await git(repo, ['remote'])).stdout
    .split('\n')
    .filter(Boolean);
  const candidates = [
    ...BASES,
    ...remotes.flatMap((remote) => BASES.map((base) => `${remote}/${base}`)),
  ].filter((name) => name !== branch);
  let best: { name: string; ahead: number } | undefined;
  for (const name of candidates) {
    const mergeBase = await git(repo, ['merge-base', name, branch]);
    if (!mergeBase.ok) continue;
    const count = await git(repo, [
      'rev-list',
      '--count',
      `${mergeBase.stdout.trim()}..${branch}`,
    ]);
    const ahead = Number(count.stdout.trim());
    if (!count.ok || Number.isNaN(ahead)) continue;
    if (!best || ahead < best.ahead) best = { name, ahead };
  }
  return best?.name;
}

async function commitsFor(
  repo: string,
  issueKey: string,
  key: RegExp,
  max = MAX_COMMITS,
  signal?: AbortSignal,
) {
  const log = await git(
    repo,
    [
      'log',
      '--all',
      '-i',
      '-F',
      `--grep=${issueKey}`,
      `-n${max * 4}`,
      '--format=%H%x1f%h %s%x1f%B%x1e',
    ],
    signal,
  );
  if (!log.ok) return [];
  return log.stdout
    .split('\x1e')
    .map((entry) => entry.trim().split('\x1f'))
    .filter(([sha, , body]) => sha && key.test(body ?? ''))
    .slice(0, max)
    .map(([sha, line]) => ({ sha, line }));
}

/**
 * Whether a branch name or a commit message in `repo` (a real path) holds
 * the key as a whole token; for Auto's choice of repositories.
 */
export async function mentionsKeyIn(
  repo: string,
  issueKey: string,
  signal?: AbortSignal,
): Promise<boolean> {
  const key = keyPattern(issueKey);
  if (await branchFor(repo, key, signal)) return true;
  return (await commitsFor(repo, issueKey, key, 1, signal)).length > 0;
}

const lines = (text: string) => text.split('\n').filter(Boolean);

/** Finds the issue's branch and changes in `repo`; null when nothing mentions the key. */
export async function findIssueCodeIn(
  repo: string,
  issueKey: string,
): Promise<IssueCode | null> {
  const key = keyPattern(issueKey);
  const [branch, commits] = await Promise.all([
    branchFor(repo, key),
    commitsFor(repo, issueKey, key),
  ]);
  if (!branch && commits.length === 0) return null;

  let files: string[] = [];
  let diff = '';
  const base = branch ? await baseFor(repo, branch) : undefined;
  if (branch && base) {
    const range = `${base}^{commit}...${branch}^{commit}`;
    const ignored = await ignoredExcludes(repo, [
      'diff',
      '--name-only',
      '-z',
      '--no-renames',
      '--end-of-options',
      range,
      '--',
      ...NOISE,
    ]);
    // Files git ignores now can't be left out: no diff rather than theirs.
    if (ignored.ok) {
      const [names, patch] = await Promise.all([
        git(repo, [
          'diff',
          ...NO_DRIVERS,
          '--name-only',
          '--end-of-options',
          range,
          '--',
          ...NOISE,
          ...ignored.excludes,
        ]),
        git(repo, [
          'diff',
          ...NO_DRIVERS,
          '--end-of-options',
          range,
          '--',
          ...NOISE,
          ...ignored.excludes,
        ]),
      ]);
      files = lines(names.stdout);
      diff = patch.stdout;
    }
  }
  if (files.length === 0 && commits.length > 0) {
    // No branch, or one already merged (or committed straight to main): the
    // commits' own changes, oldest first.
    const shas = commits.map((commit) => commit.sha).reverse();
    const ignored = await ignoredExcludes(repo, [
      'show',
      '-m',
      '--name-only',
      '-z',
      '--no-renames',
      '--format=',
      ...shas,
      '--',
      ...NOISE,
    ]);
    if (ignored.ok) {
      const [names, patch] = await Promise.all([
        git(repo, [
          'show',
          ...NO_DRIVERS,
          '--name-only',
          '--format=',
          ...shas,
          '--',
          ...NOISE,
          ...ignored.excludes,
        ]),
        git(repo, [
          'show',
          ...NO_DRIVERS,
          '--format=commit %h %s',
          ...shas,
          '--',
          ...NOISE,
          ...ignored.excludes,
        ]),
      ]);
      files = [...new Set(lines(names.stdout))];
      diff = patch.stdout;
    }
  }

  return {
    branch,
    base,
    commits: commits.map((commit) => commit.line),
    files: files.slice(0, MAX_FILES),
    diff: trim(diff, MAX_DIFF, 'use git_diff or read_file for the rest'),
  };
}
