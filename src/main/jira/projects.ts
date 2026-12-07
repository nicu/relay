import type { JiraAccount } from '../../shared/jira-connection';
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

/**
 * Who Jira assigns the project's new issues to when none is named: its lead
 * when the project's default assignee is the lead, else nobody
 * (`GET /project/{key}`; components and Automation rules may still choose
 * someone else once it's created).
 */
export async function fetchDefaultAssignee(
  client: JiraClient,
  projectKey: string,
): Promise<JiraAccount | null> {
  const project = await client.projects.getProject({
    projectIdOrKey: projectKey,
  });
  const lead = project.lead;
  if (project.assigneeType !== 'PROJECT_LEAD' || !lead?.accountId) return null;
  return {
    id: lead.accountId,
    name: lead.displayName ?? lead.accountId,
    ...(lead.avatarUrls?.['48x48']
      ? { avatarUrl: lead.avatarUrls['48x48'] }
      : {}),
  };
}
