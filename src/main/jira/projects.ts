import type { JiraClient } from './client';

/** Projects per page of Jira's project search (its maximum). */
const PAGE = 100;

/**
 * The keys of every project the user can browse (`GET /project/search`,
 * paged), so a key-shaped word (`UVX-0750749` in a member's id) is never
 * asked of Jira unless its project exists.
 */
export async function fetchProjectKeys(client: JiraClient): Promise<string[]> {
  const keys: string[] = [];
  for (let startAt = 0; ; startAt += PAGE) {
    const page = await client.projects.searchProjects({
      startAt,
      maxResults: PAGE,
    });
    const values = page.values ?? [];
    for (const project of values) if (project.key) keys.push(project.key);
    if (page.isLast !== false || values.length === 0) return keys.sort();
  }
}
