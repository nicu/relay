import { isNetworkError } from 'jira.js';
import type { StatusCategory } from '../../shared/data/models';
import { myWorkJql } from '../../shared/involvement';
import { LIST_MAX } from '../../shared/list-membership';
import type { IssueRow } from '../db/issues';
import type { JiraClient } from './client';
import { issueKeyProject } from '../../shared/issue-key';

export const ISSUE_FIELDS = [
  'summary',
  'status',
  'issuetype',
  'parent',
  'assignee',
  'project',
  'created',
  'updated',
  // Kept in `raw` for rule conditions.
  'reporter',
  'labels',
  'priority',
  'fixVersions',
  'components',
  'watches',
  // Kept in `raw` for the issue page's Details and Related.
  'issuelinks',
  'subtasks',
  'timeoriginalestimate',
  // Kept in `raw` for the epic page's Target and Timeline.
  'duedate',
  'resolutiondate',
];

const PAGE_SIZE = 100;

/**
 * My work, for the `assigned` list: open issues assigned to the user, plus
 * the ones done within `keepDays`, mapped to rows, most recent first.
 */
export async function fetchAssignedIssues(
  client: JiraClient,
  keepDays: number,
  /** Extra fields to keep in `raw` (the test steps field). */
  extraFields: string[] = [],
): Promise<IssueRow[]> {
  const rows: IssueRow[] = [];
  let nextPageToken: string | undefined;
  do {
    const page = await client.issueSearch.searchIssues({
      jql: myWorkJql(keepDays),
      fields: [...ISSUE_FIELDS, ...extraFields],
      maxResults: PAGE_SIZE,
      nextPageToken,
    });
    for (const issue of page.issues ?? []) {
      const row = toIssueRow(issue);
      if (row) rows.push(row);
    }
    nextPageToken = page.isLast ? undefined : (page.nextPageToken ?? undefined);
  } while (nextPageToken && rows.length < LIST_MAX.assigned);
  return rows;
}

/** True when a Jira call failed because the network is unreachable. */
export function isOfflineError(error: unknown) {
  return isNetworkError(error);
}

// Jira's search DTO types `fields` loosely; read it defensively.
interface FieldsDto {
  summary?: string;
  status?: { id?: string; name?: string; statusCategory?: { key?: string } };
  issuetype?: { name?: string };
  parent?: {
    key?: string;
    fields?: {
      summary?: string;
      issuetype?: { name?: string; hierarchyLevel?: number };
    };
  };
  assignee?: { accountId?: string } | null;
  project?: { key?: string };
  created?: string;
  updated?: string;
}

const CATEGORIES: Record<string, StatusCategory> = {
  new: 'new',
  indeterminate: 'indeterminate',
  done: 'done',
};

function toTime(value: string | undefined) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isNaN(time) ? 0 : time;
}

/** Jira issue DTO → `issues` row. Returns null for payloads missing a key. */
export function toIssueRow(issue: {
  id?: string;
  key?: string;
  fields?: unknown;
}): IssueRow | null {
  if (!issue.key || !issue.id) return null;
  const fields = (issue.fields ?? {}) as FieldsDto;
  const parent = fields.parent;
  const parentType = parent?.fields?.issuetype;
  // A parent one level up the hierarchy is an epic; otherwise this is a subtask.
  const parentIsEpic =
    parentType?.hierarchyLevel === 1 || parentType?.name === 'Epic';
  const parentRef = parent?.key
    ? { key: parent.key, summary: parent.fields?.summary ?? null }
    : null;

  return {
    key: issue.key,
    id: issue.id,
    project_key: fields.project?.key ?? issueKeyProject(issue.key),
    summary: fields.summary ?? '',
    status_id: fields.status?.id ?? '',
    status_name: fields.status?.name ?? 'Unknown',
    status_category:
      CATEGORIES[fields.status?.statusCategory?.key ?? ''] ?? 'indeterminate',
    issue_type: fields.issuetype?.name ?? 'Issue',
    parent_key: parentRef && !parentIsEpic ? parentRef.key : null,
    parent_summary: parentRef && !parentIsEpic ? parentRef.summary : null,
    epic_key: parentRef && parentIsEpic ? parentRef.key : null,
    epic_summary: parentRef && parentIsEpic ? parentRef.summary : null,
    assignee_id: fields.assignee?.accountId ?? null,
    created_at: toTime(fields.created),
    updated_at: toTime(fields.updated),
    raw: JSON.stringify(issue),
  };
}
