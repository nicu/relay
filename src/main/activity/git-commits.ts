// The user's commits in one linked repository (docs/plans/activity.md): every
// local branch since a date, by the author email git resolves there or one of
// the user's commit emails (Settings › Repositories), each
// with the branch it was found on and the issue keys of its message, or else
// of the issue-named branch it alone is on.
// Git runs with the Assistant's safe settings, so a repository's config
// never runs a program.

import { issueKeysIn } from '../../shared/issue-key';
import { git } from '../assistant/tools/run';
import type { CommitRow } from '../db/activity';
import { mapLimit } from '../jira/worklogs';

/** Branches that collect everyone's work: a commit on them names no branch. */
const BASE_BRANCHES = ['main', 'master', 'develop'];
// One git at a time: starting a process holds main's thread for a moment,
// and several started together hold it for all of them at once.
const CONCURRENCY = 1;

const FIELD = '\x1f';
const RECORD = '\x1e';

/** Git's output, or an error with git's own words. */
async function gitOut(repo: string, args: string[]): Promise<string> {
  const result = await git(repo, args);
  if (!result.ok)
    throw new Error(result.stderr.trim() || `git ${args[0]} failed`);
  return result.stdout;
}

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The `user.email` git resolves in `repo` (local or global), lower case; '' without one. */
export async function gitUserEmail(repo: string): Promise<string> {
  const email = await gitOut(repo, ['config', '--get', 'user.email']).catch(
    () => '',
  );
  return email.trim().toLowerCase();
}

/**
 * Commits in `repo` since `since` (epoch ms) by its `user.email` or one of
 * `commitEmails` (lower case).
 */
export async function scanCommits(
  repoId: string,
  repo: string,
  since: number,
  commitEmails: readonly string[],
): Promise<CommitRow[]> {
  const emails = new Set([await gitUserEmail(repo), ...commitEmails]);
  emails.delete('');
  if (emails.size === 0)
    throw new Error(
      'Git has no user.email set for this repository: add yours in Settings › Repositories.',
    );
  const after = `--since=${new Date(since).toISOString()}`;

  const log = await gitOut(repo, [
    'log',
    '--branches',
    after,
    // Several `--author`s: a commit by any of them.
    ...[...emails].map((email) => `--author=<${escapeRegex(email)}>`),
    '--regexp-ignore-case',
    // `%S`: the branch it was reached from (`--source`).
    '--source',
    `--format=%H${FIELD}%aI${FIELD}%ae${FIELD}%S${FIELD}%s${FIELD}%b${RECORD}`,
  ]);
  const commits: CommitRow[] = [];
  for (const record of log.split(RECORD)) {
    const [sha, date, author, source = '', subject = '', body = ''] = record
      .trim()
      .split(FIELD);
    // `--author` is a pattern; only the exact address counts.
    if (!sha || !emails.has(author?.toLowerCase() ?? '')) continue;
    commits.push({
      repoId,
      sha,
      at: Date.parse(date),
      subject,
      issueKeys: issueKeysIn(`${subject}\n${body}`),
      branch: source.replace(/^refs\/heads\//, '') || null,
    });
  }

  const unkeyed = new Map(
    commits.filter((c) => c.issueKeys.length === 0).map((c) => [c.sha, c]),
  );
  if (unkeyed.size === 0) return commits;

  // Branches named for an issue, changed since `since`: their own commits
  // (not on a base branch) take the branch's key.
  const refs = await gitOut(repo, [
    'for-each-ref',
    `--format=%(refname:short)${FIELD}%(committerdate:unix)`,
    'refs/heads',
  ]);
  const branches: { name: string; keys: string[] }[] = [];
  const bases: string[] = [];
  for (const line of refs.split('\n')) {
    const [name, date] = line.split(FIELD);
    if (!name) continue;
    if (BASE_BRANCHES.includes(name)) bases.push(name);
    else if (Number(date) * 1000 >= since) {
      const keys = issueKeysIn(name);
      if (keys.length > 0) branches.push({ name, keys });
    }
  }
  await mapLimit(branches, CONCURRENCY, async (branch) => {
    const own = await gitOut(repo, [
      'rev-list',
      after,
      branch.name,
      ...bases.map((base) => `^${base}`),
      '--',
    ]).catch(() => '');
    for (const sha of own.split('\n')) {
      const commit = unkeyed.get(sha.trim());
      if (!commit || commit.issueKeys.length > 0) continue;
      commit.issueKeys = branch.keys;
      commit.branch = branch.name;
    }
  });
  return commits;
}

/**
 * The repository's `origin` as a web address (`https://github.com/o/r`);
 * null without one.
 */
export async function remoteWebUrl(repo: string): Promise<string | null> {
  const url = await gitOut(repo, ['remote', 'get-url', 'origin']).catch(
    () => '',
  );
  return webUrlOf(url.trim());
}

/**
 * A remote's url (https, ssh or scp-like) as its site's address. Azure
 * DevOps' ssh form (`ssh.dev.azure.com:v3/org/project/repo`) becomes its
 * `dev.azure.com/org/project/_git/repo`.
 */
export function webUrlOf(url: string): string | null {
  const match =
    /^(?:https?|ssh|git):\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+?)(?:\.git)?\/?$/.exec(
      url,
    ) ?? /^(?:[^@]+@)?([^:/]+):(?!\/)(.+?)(?:\.git)?\/?$/.exec(url);
  if (!match) return null;
  const [, host, path] = match;
  const azureSsh = /^v3\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(path);
  if (
    azureSsh &&
    /(^|\.)(ssh\.dev\.azure\.com|vs-ssh\.visualstudio\.com)$/.test(host)
  ) {
    const [, org, project, name] = azureSsh;
    return `https://dev.azure.com/${org}/${project}/_git/${name}`;
  }
  return `https://${host}/${path}`;
}

/**
 * A commit's or branch's page on the remote's site: GitHub's and GitLab's
 * paths, Bitbucket's, Azure DevOps' (`?version=GB<branch>`).
 */
export function remotePage(
  web: string,
  page: { sha: string } | { branch: string },
): string {
  const host = new URL(web).hostname;
  const azure = host === 'dev.azure.com' || host.endsWith('.visualstudio.com');
  const bitbucket = host.includes('bitbucket');
  if ('sha' in page)
    return `${web}/${bitbucket ? 'commits' : 'commit'}/${page.sha}`;
  if (azure) return `${web}?version=GB${encodeURIComponent(page.branch)}`;
  return `${web}/${bitbucket ? 'branch' : 'tree'}/${encodeURIComponent(page.branch).replace(/%2F/g, '/')}`;
}
