import { MY_OPEN_WORK_JQL } from '../../shared/involvement';
import type { JiraConnectionSummary } from '../../shared/jira-connection';
import type { JiraClient } from './client';

/** What the Connected screen reports: open assigned issues and their projects. */
export async function fetchConnectionSummary(
  client: JiraClient,
): Promise<JiraConnectionSummary> {
  const [count, page] = await Promise.all([
    client.issueSearch.countIssues({ jql: MY_OPEN_WORK_JQL }),
    client.issueSearch.searchIssues({
      jql: MY_OPEN_WORK_JQL,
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
