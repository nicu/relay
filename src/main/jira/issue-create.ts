// Creating issues, for the outbox (sync/outbox.ts), and the issue types a
// project offers for it (the New issue form).

import type { AdfDoc } from '../../shared/rich-text';
import type { IssueRow } from '../db/issues';
import type { JiraClient } from './client';
import { jqlString, searchJql } from './jql';
import type { IssueTypeRef } from '../../shared/jira-site';

export type { IssueTypeRef };

/** What creating an issue sends (`POST /issue`). */
export interface NewIssueFields {
  projectKey: string;
  typeId: string;
  summary: string;
  description?: AdfDoc | null;
  /** Someone; `null` nobody; absent: whoever Jira gives new issues to. */
  assigneeId?: string | null;
  /** The epic it goes in (`parent`). */
  epicKey?: string | null;
  /** Any other fields, as Jira takes them (a draft's, set before publishing). */
  fields?: Record<string, unknown>;
}

export async function createIssue(
  client: JiraClient,
  fields: NewIssueFields,
): Promise<{ id: string; key: string }> {
  const created = await client.issues.createIssue({
    fields: {
      project: { key: fields.projectKey },
      issuetype: { id: fields.typeId },
      summary: fields.summary,
      ...(fields.description ? { description: fields.description } : {}),
      ...(fields.assigneeId
        ? { assignee: { accountId: fields.assigneeId } }
        : fields.assigneeId === null
          ? { assignee: null }
          : {}),
      ...(fields.epicKey ? { parent: { key: fields.epicKey } } : {}),
      ...fields.fields,
    },
  });
  if (!created.id || !created.key) {
    throw new Error('Jira created the issue but returned no key.');
  }
  return { id: created.id, key: created.key };
}

/**
 * The issue the user created lately in the project with this title, if Jira
 * has it (a create whose answer was lost).
 */
export async function findCreated(
  client: JiraClient,
  projectKey: string,
  summary: string,
  since: number,
): Promise<IssueRow | null> {
  const rows = await searchJql(
    client,
    `project = ${jqlString(projectKey)} AND reporter = currentUser() AND created >= -1d ORDER BY created DESC`,
    20,
  );
  return (
    rows.find((row) => row.summary === summary && row.created_at >= since) ??
    null
  );
}

/** The issue types a project offers for new issues (subtasks left out). */
export async function fetchIssueTypes(
  client: JiraClient,
  projectKey: string,
): Promise<IssueTypeRef[]> {
  const page = await client.issues.getCreateIssueMetaIssueTypes({
    projectIdOrKey: projectKey,
    maxResults: 50,
  });
  const types = ((page as { issueTypes?: unknown[]; values?: unknown[] })
    .issueTypes ??
    (page as { values?: unknown[] }).values ??
    []) as { id?: string; name?: string; subtask?: boolean }[];
  return types
    .filter((type) => type.id && type.name)
    .map((type) => ({
      id: String(type.id),
      name: String(type.name),
      subtask: !!type.subtask,
    }));
}
