// What product knowledge reads from Jira (docs/plans/product-knowledge.md
// §9): every issue of a project with its description as ADF, every comment,
// the full changelog, and the project's versions and components. Raw DTOs
// only; knowledge/sources/jira-items.ts maps them to log items.

import type { JiraClient } from './client';
import type { CommentDto, CommentPageDto } from './issue-details';
import { isTruncated } from './issue-details';
import { jqlDate } from './inbox';

/** Issues per search page, and comments or changelog entries per page. */
const PAGE_SIZE = 100;

/** What an issue's knowledge item reads, and its comments and changelog inline. */
export const KNOWLEDGE_FIELDS = [
  'summary',
  'issuetype',
  'status',
  'resolution',
  'fixVersions',
  'components',
  'labels',
  'parent',
  'project',
  'reporter',
  'updated',
  'description',
  'comment',
];

export interface UserDto {
  accountId?: string;
  displayName?: string;
}

export interface HistoryDto {
  id?: string;
  author?: UserDto | null;
  created?: string;
  items?: {
    field?: string;
    fromString?: string | null;
    toString?: string | null;
  }[];
}

/** One page of a changelog: inline in a search, or `GET /issue/{key}/changelog`. */
interface ChangelogPageDto {
  startAt?: number;
  maxResults?: number;
  total?: number;
  histories?: HistoryDto[];
}

export interface KnowledgeIssueDto {
  id?: string;
  key?: string;
  fields?: {
    summary?: string;
    issuetype?: { name?: string };
    status?: { name?: string; statusCategory?: { key?: string } };
    resolution?: { name?: string } | null;
    fixVersions?: { name?: string }[];
    components?: { name?: string }[];
    labels?: string[];
    parent?: { key?: string } | null;
    project?: { key?: string };
    reporter?: UserDto | null;
    updated?: string;
    description?: unknown;
    comment?: CommentPageDto;
  };
  changelog?: ChangelogPageDto;
}

export interface VersionDto {
  id?: string;
  name?: string;
  releaseDate?: string;
  released?: boolean;
  archived?: boolean;
}

export interface ComponentDto {
  id?: string;
  name?: string;
  lead?: UserDto | null;
}

/** An issue with every comment and every changelog entry it has. */
export interface CompleteIssueDto {
  issue: KnowledgeIssueDto;
  comments: CommentDto[];
  histories: HistoryDto[];
}

/**
 * A project's issues, oldest change first (so a cursor can follow what was
 * read), from `since` when given: JQL dates use the Jira profile's time
 * zone, so it asks a day early (`jqlDate`) and the log drops what's unchanged.
 */
export const knowledgeJql = (project: string, since: number | null) =>
  `project = "${project}"${since === null ? '' : ` AND updated >= "${jqlDate(since)}"`} ORDER BY updated ASC, key ASC`;

/** About how many issues a query finds, for progress only. */
export async function countKnowledgeIssues(
  client: JiraClient,
  jql: string,
  signal?: AbortSignal,
): Promise<number> {
  const result = await client.issueSearch.countIssues({ jql }, { signal });
  return result.count ?? 0;
}

/** One page of a knowledge search, with comments and changelog inline. */
export async function searchKnowledgeIssues(
  client: JiraClient,
  jql: string,
  nextPageToken: string | undefined,
  signal?: AbortSignal,
): Promise<{ issues: KnowledgeIssueDto[]; nextPageToken?: string }> {
  const page = await client.issueSearch.searchIssues(
    {
      jql,
      fields: KNOWLEDGE_FIELDS,
      expand: 'changelog',
      maxResults: PAGE_SIZE,
      nextPageToken,
    },
    { signal },
  );
  return {
    issues: (page.issues ?? []) as KnowledgeIssueDto[],
    nextPageToken: page.isLast ? undefined : (page.nextPageToken ?? undefined),
  };
}

/** Every comment of an issue, oldest first, paged. */
async function fetchAllComments(
  client: JiraClient,
  key: string,
  signal?: AbortSignal,
): Promise<CommentDto[]> {
  const comments: CommentDto[] = [];
  for (let startAt = 0; ;) {
    const page = await client.issueComments.getComments(
      { issueIdOrKey: key, orderBy: 'created', startAt, maxResults: PAGE_SIZE },
      { signal },
    );
    const batch = (page.comments ?? []) as CommentDto[];
    comments.push(...batch);
    startAt += batch.length;
    if (batch.length === 0 || startAt >= (page.total ?? startAt))
      return comments;
  }
}

/** Every changelog entry of an issue, oldest first, paged. */
async function fetchAllHistories(
  client: JiraClient,
  key: string,
  signal?: AbortSignal,
): Promise<HistoryDto[]> {
  const histories: HistoryDto[] = [];
  for (let startAt = 0; ;) {
    const page = await client.issues.getChangeLogs(
      { issueIdOrKey: key, startAt, maxResults: PAGE_SIZE },
      { signal },
    );
    const batch = (page.values ?? []) as HistoryDto[];
    histories.push(...batch);
    startAt += batch.length;
    if (batch.length === 0 || page.isLast || startAt >= (page.total ?? startAt))
      return histories;
  }
}

/**
 * The issue as the search returned it, with its comments and changelog read
 * in full only when the search truncated them.
 */
export async function completeIssue(
  client: JiraClient,
  issue: KnowledgeIssueDto,
  signal?: AbortSignal,
): Promise<CompleteIssueDto> {
  const key = issue.key ?? '';
  const inline = issue.fields?.comment;
  const changelog = issue.changelog;
  const histories = changelog?.histories ?? [];
  const [comments, allHistories] = await Promise.all([
    isTruncated(inline)
      ? fetchAllComments(client, key, signal)
      : (inline?.comments ?? []),
    (changelog?.total ?? histories.length) > histories.length
      ? fetchAllHistories(client, key, signal)
      : histories,
  ]);
  return { issue, comments, histories: allHistories };
}

/** Every version of a project, released and archived included. */
export async function fetchAllVersions(
  client: JiraClient,
  project: string,
  signal?: AbortSignal,
): Promise<VersionDto[]> {
  return (await client.projectVersions.getProjectVersions(
    { projectIdOrKey: project },
    { signal },
  )) as VersionDto[];
}

/** Every component of a project, with its lead. */
export async function fetchComponents(
  client: JiraClient,
  project: string,
  signal?: AbortSignal,
): Promise<ComponentDto[]> {
  return (await client.projectComponents.getProjectComponents(
    { projectIdOrKey: project },
    { signal },
  )) as ComponentDto[];
}
