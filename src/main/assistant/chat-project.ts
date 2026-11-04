// Which project a chat is about: where a repository pick becomes the default.

import { ANY_PROJECT, type RepoChoice } from '../../shared/assistant';
import type { Conversation } from '../../shared/conversations';
import type { Preferences } from '../../shared/settings';
import type { Queries } from '../data/queries';

type IssueQueries = Pick<Queries, 'issueDetails'>;

/** The issue's project, as the app holds it or from its key. */
export const projectOf = (queries: IssueQueries, key: string) =>
  queries.issueDetails({ key }).data?.issue.projectKey ??
  key.replace(/-\d+$/, '').toUpperCase();

/**
 * A chat's project, for its default pick: its scope's, else the one its
 * tags share, else `*`.
 */
export function scopeProject(
  queries: IssueQueries,
  conversation: Pick<Conversation, 'scope' | 'tags'>,
): string {
  const scope = conversation.scope;
  if (scope?.kind === 'project') return scope.key;
  const projects = new Set(
    conversation.tags.map((key) => projectOf(queries, key)),
  );
  return projects.size === 1 ? [...projects][0] : ANY_PROJECT;
}

/** The project's last pick (`projectRepos`), to tick when asking. */
export function lastPick(
  prefs: Preferences,
  project: string,
): RepoChoice | undefined {
  const last = prefs.projectRepos[project];
  if (!last?.length) return undefined;
  return last.includes('all') ? 'all' : last;
}
