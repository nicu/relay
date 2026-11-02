// Which linked repositories a run may read and a question offers. Git never
// runs here: Auto's key search runs in the worker (tools/resolve.ts) over
// these candidates.

import type { RepoChoice, Repository } from '../../shared/assistant';
import type { RepoQuestion } from '../../shared/conversations';

/** The issue as repository choice sees it: the key its code would name. */
export interface RepoIssue {
  key: string;
  projectKey: string;
}

/**
 * What a run may read: the chat's pick (`all`, or ids), or for `auto` every
 * linked repository, which the worker narrows to those whose code names the
 * issue, else asks (`resolveRepos`, tools/resolve.ts). `last`: the last pick
 * for the chat's project, pre-selected when it asks.
 */
export interface RepoCandidates {
  choice: RepoChoice;
  repos: Repository[];
  last?: RepoChoice;
}

/** The candidates for a run (`last`: `projectRepos` for its project). */
export function repoCandidates(
  repositories: Repository[],
  choice: RepoChoice,
  last?: string[],
): RepoCandidates {
  if (choice === 'auto' || choice === 'all') {
    const kept = last?.includes('all')
      ? 'all'
      : last?.filter((id) => repositories.some((repo) => repo.id === id));
    return {
      choice,
      repos: [...repositories],
      ...(kept && kept.length > 0 ? { last: kept } : {}),
    };
  }
  const picked = new Set(choice);
  return {
    choice,
    repos: repositories.filter((repo) => picked.has(repo.id)),
  };
}

/**
 * What a repository question offers: every linked repository, the last
 * pick for the project ticked (all of them for `all`). NotFound: none
 * ticked (the ones searched had nothing).
 */
export function questionCandidates(
  kind: RepoQuestion['kind'],
  repositories: Repository[],
  last?: RepoChoice,
): RepoQuestion['candidates'] {
  const ticked = (repo: Repository) =>
    kind === 'ambiguous' &&
    (last === 'all' || (Array.isArray(last) && last.includes(repo.id)));
  return repositories.map((repo) => ({
    id: repo.id,
    name: repo.name,
    reason: '',
    ...(ticked(repo) ? { suggested: true } : {}),
  }));
}
