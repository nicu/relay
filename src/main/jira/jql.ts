import { isApiError } from 'jira.js';
import type { IssueRow } from '../db/issues';
import type { JiraClient } from './client';
import { ISSUE_FIELDS, toIssueRow } from './issues';

const PAGE_SIZE = 100;

/** Issues matching a JQL query, in Jira's order, at most `limit` of them. */
export async function searchJql(
  client: JiraClient,
  jql: string,
  limit: number,
  /** Extra fields to keep in `raw` (the test steps field). */
  extraFields: string[] = [],
): Promise<IssueRow[]> {
  const rows: IssueRow[] = [];
  let nextPageToken: string | undefined;
  do {
    const page = await client.issueSearch.searchIssues({
      jql,
      fields: [...ISSUE_FIELDS, ...extraFields],
      maxResults: Math.min(PAGE_SIZE, limit - rows.length),
      nextPageToken,
    });
    for (const issue of page.issues ?? []) {
      const row = toIssueRow(issue);
      if (row) rows.push(row);
    }
    nextPageToken = page.isLast ? undefined : (page.nextPageToken ?? undefined);
  } while (nextPageToken && rows.length < limit);
  return rows.slice(0, limit);
}

/**
 * Jira's own words when it refused the query itself (a 400: syntax, unknown
 * fields or values), or null for any other failure.
 */
export function jqlSyntaxError(error: unknown): string | null {
  if (!isApiError(error) || error.status !== 400) return null;
  const body = error.body as { errorMessages?: unknown } | undefined;
  const messages = Array.isArray(body?.errorMessages)
    ? body.errorMessages.filter((m): m is string => typeof m === 'string')
    : [];
  return messages.length ? messages.join(' ') : error.message;
}
