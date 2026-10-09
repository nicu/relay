import type { JiraConnectionSummary } from '../../shared/jira-connection';
import type { JiraClient } from './client';

const OPEN_ASSIGNED = 'assignee = currentUser() AND statusCategory != Done';

/** What the Connected screen reports: open assigned issues and their projects. */
export async function fetchConnectionSummary(
  client: JiraClient,
): Promise<JiraConnectionSummary> {
  const [count, page] = await Promise.all([
    client.issueSearch.countIssues({ jql: OPEN_ASSIGNED }),
    client.issueSearch.searchIssues({
      jql: OPEN_ASSIGNED,
      fields: ['project'],
      maxResults: 100,
    }),
  ]);
  const projects = new Set<string>();
  for (const issue of page.issues ?? []) {
    const key = (issue.fields as { project?: { key?: string } } | undefined)
      ?.project?.key;
    if (key) projects.add(key);
  }
  return { projects: [...projects].sort(), openAssigned: count.count ?? 0 };
}
