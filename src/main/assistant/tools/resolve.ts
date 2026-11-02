// Auto's last step, in the worker (git never runs in main): of the
// repositories main sent (repo-candidates.ts › repoCandidates), the only one
// linked, or those whose branch name or commits name the issue; else it
// asks (`unsure`, an issue's chat), or reads all (a general chat, or a turn
// nobody can be asked about).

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
  /** Said in the conversation when it read all of them unasked. */
  note?: string;
  /**
   * Asked not to guess, Auto couldn't tell: several linked, none naming
   * the issue. Nothing is read; the user is asked (a repository question).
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

/**
 * The repositories a run reads, and how they were chosen. Picked ids:
 * those ('picked'); `all`: every one ('all'). Auto: the only one linked
 * ('only'); else those whose branch or commits name the issue ('key');
 * else, with `askWhenUnsure`, `unsure`; else every one, with a note
 * ('all'). 'none' when there is nothing to read.
 */
export async function resolveRepos(
  candidates: { choice: RepoChoice; repos: Repository[] },
  issueKey: string | null,
  signal?: AbortSignal,
  askWhenUnsure = false,
): Promise<ResolvedRepos> {
  const { choice, repos } = candidates;
  if (repos.length === 0) return { repos: [], resolution: 'none' };
  if (choice === 'all')
    return { repos: repos.map(codeRepo), resolution: 'all' };
  if (choice !== 'auto')
    return { repos: repos.map(codeRepo), resolution: 'picked' };
  if (repos.length === 1)
    return { repos: repos.map(codeRepo), resolution: 'only' };

  if (issueKey) {
    const key = issueKey.trim();
    const found = await Promise.all(
      repos.map((repo) => mentions(repo, key, signal)),
    );
    const withKey = repos.filter((_, index) => found[index]);
    if (withKey.length > 0)
      return { repos: withKey.map(codeRepo), resolution: 'key' };
  }
  if (askWhenUnsure) return { repos: [], resolution: 'none', unsure: true };
  // No issue to look for (a general chat): all of them, as expected, so
  // nothing to say.
  return {
    repos: repos.map(codeRepo),
    resolution: 'all',
    ...(issueKey
      ? {
          note: `No code mentions ${issueKey.trim()} yet; read every linked repository.`,
        }
      : {}),
  };
}
