// Auto's last step, in the worker (git never runs in main): of the
// candidates main sent (repositories.ts › repoCandidates), the ones where
// the issue's key shows in a branch name or commit; else the mapped ones;
// else all of them, saying so.

import type {
  Repository,
  RepoChoice,
  RepoResolution,
} from '../../../shared/assistant';
import { realRepo } from './confine';
import { mentionsKeyIn } from './issue';

/** A repository as the code tools see it: its name prefixes its paths. */
export interface CodeRepo {
  name: string;
  /** Absolute folder. */
  path: string;
}

export interface ResolvedRepos {
  repos: CodeRepo[];
  resolution: RepoResolution;
  /** Said in the conversation when Auto fell back ("No code mentions PAY-12 yet…"). */
  note?: string;
  /**
   * Asked not to guess, Auto couldn't tell: several of the project's
   * repositories, none naming the key, no mapping. Nothing is read; the
   * user is asked (a repository question).
   */
  unsure?: true;
}

const codeRepo = ({ name, path }: Repository): CodeRepo => ({ name, path });

/** Whether `repo` mentions the key; a folder git can't read doesn't. */
async function mentions(repo: Repository, key: string, signal?: AbortSignal) {
  try {
    return await mentionsKeyIn(await realRepo(repo.path), key, signal);
  } catch {
    return false;
  }
}

/** The project part of an issue key (`PAY-12` → `PAY`). */
const projectOf = (key: string) => key.replace(/-\d+$/, '').toUpperCase();

/**
 * The repositories a run reads, and how they were chosen. Picked ids:
 * those ('picked'). Auto with an issue: the candidates (the project's and
 * the mapped ones) whose branch or commit names the key ('key'); else the
 * mapped ones ('mapping'); else every one of the project's ('project'),
 * with a note; with `askWhenUnsure` and more than one of them, `unsure`
 * instead. Auto with no issue: every candidate. 'none' when there is
 * nothing to read.
 */
export async function resolveRepos(
  candidates: {
    choice: RepoChoice;
    repos: Repository[];
    mapped: Repository[];
    remembered?: Repository[];
  },
  issueKey: string | null,
  signal?: AbortSignal,
  askWhenUnsure = false,
): Promise<ResolvedRepos> {
  if (candidates.choice !== 'auto') {
    return candidates.repos.length > 0
      ? { repos: candidates.repos.map(codeRepo), resolution: 'picked' }
      : { repos: [], resolution: 'none' };
  }
  const remembered = candidates.remembered ?? [];
  const all = [...candidates.repos];
  for (const repo of [...candidates.mapped, ...remembered])
    if (!all.some((other) => other.id === repo.id)) all.push(repo);
  if (all.length === 0) {
    return {
      repos: [],
      resolution: 'none',
      ...(issueKey
        ? {
            note: `No repository serves ${projectOf(issueKey)}; link one in Settings › Model › Repositories.`,
          }
        : {}),
    };
  }
  if (!issueKey) return { repos: all.map(codeRepo), resolution: 'project' };

  const key = issueKey.trim();
  const found = await Promise.all(
    all.map((repo) => mentions(repo, key, signal)),
  );
  const withKey = all.filter((_, index) => found[index]);
  if (withKey.length > 0)
    return { repos: withKey.map(codeRepo), resolution: 'key' };

  // No code mentions it: the project's remembered choice, as if picked.
  if (remembered.length > 0)
    return { repos: remembered.map(codeRepo), resolution: 'picked' };

  if (candidates.mapped.length > 0) {
    return {
      repos: candidates.mapped.map(codeRepo),
      resolution: 'mapping',
      note: `No code mentions ${key} yet; read the repositories its components or labels point to.`,
    };
  }
  if (askWhenUnsure && candidates.repos.length > 1) {
    return { repos: [], resolution: 'none', unsure: true };
  }
  return {
    repos: candidates.repos.map(codeRepo),
    resolution: 'project',
    note: `No code mentions ${key} yet; read every ${projectOf(key)} repository.`,
  };
}
