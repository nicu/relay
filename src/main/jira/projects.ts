import type { ProjectRef } from '../../shared/projects';
import type { JiraClient } from './client';

/** Projects per page of Jira's project search (its maximum). */
const PAGE = 100;

/**
 * Every project the user can browse (`GET /project/search`, paged), by key,
 * so a key-shaped word (`UVX-0750749` in a member's id) is never asked of
 * Jira unless its project exists; named for the setup's project list.
 */
export async function fetchProjects(client: JiraClient): Promise<ProjectRef[]> {
  const projects: ProjectRef[] = [];
  for (let startAt = 0; ; startAt += PAGE) {
    const page = await client.projects.searchProjects({
      startAt,
      maxResults: PAGE,
    });
    const values = page.values ?? [];
    for (const project of values)
      if (project.key)
        projects.push({ key: project.key, name: project.name || project.key });
    if (page.isLast !== false || values.length === 0)
      return projects.sort((a, b) => a.key.localeCompare(b.key));
  }
}
