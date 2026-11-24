// Jira's people: its user search, as the app names someone.

import type { Person } from '../../shared/data/models';
import type { JiraClient } from './client';

/** A user as Jira's search answers one. */
interface UserDto {
  accountId?: string;
  accountType?: string;
  displayName?: string;
  active?: boolean;
  avatarUrls?: Record<string, string>;
}

/**
 * People (not apps, nor deactivated users) whose name or email starts with
 * `query`, as Jira's user search finds them, each once, at most `limit`.
 */
export async function searchUsers(
  client: JiraClient,
  query: string,
  limit: number,
): Promise<Person[]> {
  const users = (await client.userSearch.findUsers({
    query,
    maxResults: limit,
  })) as UserDto[];
  const seen = new Set<string>();
  const people: Person[] = [];
  for (const user of users) {
    if (!user.accountId || seen.has(user.accountId)) continue;
    if (user.accountType && user.accountType !== 'atlassian') continue;
    if (user.active === false) continue;
    seen.add(user.accountId);
    people.push({
      id: user.accountId,
      name: user.displayName ?? user.accountId,
      avatarUrl: user.avatarUrls?.['48x48'],
    });
  }
  return people;
}
