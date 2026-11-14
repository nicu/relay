// A repository's branches and release candidates, for the knowledge log's
// `git:<repo>#refs` item (docs/plans/git-status.md): every branch but the
// base ones, local or only on a remote, with its own commits (those not on
// the default branch) and whether its tip is merged; and the newest
// pre-release tag (`v2.4.0-rc2`) of each release not tagged yet, with the
// commits it holds that no release tag does. Read-only, a few git calls
// whatever the number of branches; the same refs give the same item.

import { isBaseBranch } from '../../../shared/git-branches';
import {
  compareReleaseNames,
  releaseName,
} from '../../../shared/knowledge/releases-names';
import type {
  GitBranchCommit,
  GitBranchRef,
  GitCandidateTag,
  GitRefsContent,
} from '../../../shared/knowledge/types';
import { git } from '../../assistant/tools/run';
import { gitLines } from './git-stream';

const FIELD = '\x1f';
/** A branch's own commits kept, newest first. */
const BRANCH_COMMITS = 50;
/** Commits read off branches at most, across them all. */
const MAX_BRANCH_COMMITS = 5000;

/** `v2.4.0-rc2`, `release-2.4.0-beta.1`: the release a candidate leads to. */
const CANDIDATE =
  /^((?:(?:release|rel|version)[-_/ ]?)?v?\d+(?:\.\d+){1,3})[-.]?(?:rc|beta|alpha|pre|preview)[-.]?\d*$/i;

/** The release a pre-release tag leads to, or null. */
export function candidateRelease(tag: string): string | null {
  const match = CANDIDATE.exec(tag.trim());
  return match ? releaseName(match[1]) : null;
}

/** The default branch's name: `origin/HEAD`'s, `main`, `master`, the current one. */
async function baseName(repo: string, signal?: AbortSignal) {
  const origin = await git(
    repo,
    ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'],
    signal,
  );
  if (origin.ok && origin.stdout.trim())
    return origin.stdout.trim().replace(/^[^/]+\//, '');
  for (const name of ['main', 'master']) {
    const found = await git(
      repo,
      ['rev-parse', '--verify', '--quiet', `refs/heads/${name}`],
      signal,
    );
    if (found.ok && found.stdout.trim()) return name;
  }
  const current = await git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'], signal);
  return current.ok ? current.stdout.trim() : 'HEAD';
}

/** The refs item's content for a repository whose default branch is at `head`. */
export async function readRefs(
  path: string,
  repo: string,
  head: string,
  releaseTagShas: readonly string[],
  signal?: AbortSignal,
): Promise<GitRefsContent> {
  const base = await baseName(path, signal);
  const merged = new Set(
    await gitLines(
      path,
      [
        'for-each-ref',
        `--merged=${head}`,
        '--format=%(refname)',
        'refs/heads',
        'refs/remotes',
      ],
      { signal },
    ),
  );
  const lines = await gitLines(
    path,
    [
      'for-each-ref',
      `--format=%(refname)${FIELD}%(objectname)${FIELD}%(committerdate:unix)${FIELD}%(upstream:track)`,
      'refs/heads',
      'refs/remotes',
    ],
    { signal },
  );
  // Local branches first, so one also on a remote is read once, as local.
  const byName = new Map<string, GitBranchRef & { ref: string }>();
  for (const line of lines.sort((a, b) =>
    a.startsWith('refs/heads/') === b.startsWith('refs/heads/')
      ? a < b
        ? -1
        : 1
      : a.startsWith('refs/heads/')
        ? -1
        : 1,
  )) {
    const [ref, sha, date, track] = line.split(FIELD);
    const local = ref.startsWith('refs/heads/');
    const name = local
      ? ref.slice('refs/heads/'.length)
      : ref.replace(/^refs\/remotes\/[^/]+\//, '');
    if (isBaseBranch(name) || byName.has(name)) continue;
    byName.set(name, {
      ref,
      name,
      remote: !local,
      sha,
      at: Number(date) * 1000,
      merged: merged.has(ref),
      gone: track === '[gone]',
      commits: [],
    });
  }
  // Every branch's own commits in one walk: `%S` names the ref it came from.
  const unmerged = [...byName.values()].filter((branch) => !branch.merged);
  if (unmerged.length > 0) {
    const byRef = new Map(unmerged.map((branch) => [branch.ref, branch]));
    const records = await gitLines(
      path,
      [
        'log',
        '--source',
        `--max-count=${MAX_BRANCH_COMMITS}`,
        '--encoding=UTF-8',
        '--no-color',
        `--format=%H${FIELD}%S${FIELD}%ct${FIELD}%an${FIELD}%ae${FIELD}%s`,
        '--stdin',
      ],
      {
        signal,
        input: `${[...unmerged.map((branch) => branch.ref), `^${head}`].join('\n')}\n`,
      },
    );
    for (const record of records) {
      const [sha, source, date, name, email, subject = ''] =
        record.split(FIELD);
      const branch = byRef.get(source);
      if (!branch || branch.commits.length >= BRANCH_COMMITS) continue;
      const commit: GitBranchCommit = {
        sha,
        subject,
        at: Number(date) * 1000,
        author: email
          ? { kind: 'git', value: email.toLowerCase(), ...(name && { name }) }
          : null,
      };
      branch.commits.push(commit);
    }
  }
  const branches = [...byName.values()]
    .map(({ ref: _ref, ...branch }) => branch)
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  return {
    repo,
    base,
    branches,
    candidates: await candidates(path, releaseTagShas, signal),
  };
}

/** The newest candidate of each release with no release tag, and what it adds. */
async function candidates(
  path: string,
  releaseTagShas: readonly string[],
  signal?: AbortSignal,
): Promise<GitCandidateTag[]> {
  const lines = await gitLines(
    path,
    [
      'for-each-ref',
      `--format=%(refname:short)${FIELD}%(objectname)${FIELD}%(*objectname)${FIELD}%(creatordate:unix)`,
      'refs/tags',
    ],
    { signal },
  );
  const released = new Set<string>();
  const newest = new Map<string, Omit<GitCandidateTag, 'commits'>>();
  for (const line of lines) {
    const [name, object, peeled, date] = line.split(FIELD);
    const release = releaseName(name);
    if (release) {
      released.add(release);
      continue;
    }
    const leads = candidateRelease(name);
    if (!leads) continue;
    const at = Number(date) * 1000;
    const before = newest.get(leads);
    if (!before || at > before.at || (at === before.at && name > before.name))
      newest.set(leads, { name, release: leads, sha: peeled || object, at });
  }
  const found: GitCandidateTag[] = [];
  for (const candidate of [...newest.values()].sort((a, b) =>
    compareReleaseNames(a.release, b.release),
  )) {
    if (
      [...released].some(
        (name) => compareReleaseNames(name, candidate.release) === 0,
      )
    )
      continue;
    const commits = await gitLines(
      path,
      ['rev-list', '--stdin'],
      {
        signal,
        input: `${[candidate.sha, ...releaseTagShas.map((sha) => `^${sha}`)].join('\n')}\n`,
      },
    );
    found.push({ ...candidate, commits });
  }
  return found;
}
