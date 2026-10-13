import type {
  IssueAttachmentRow,
  IssueCommentRow,
  IssueDetailsRow,
  IssueRemoteLinkRow,
} from '../db/issue-details';
import { adfMarkdown } from './adf';
import type { JiraClient } from './client';
import { ISSUE_FIELDS, toIssueRow } from './issues';
import { mapLimit } from './worklogs';

const PAGE_SIZE = 100;
/** Stops a runaway thread from paging forever. */
const MAX_COMMENTS = 2000;
/** `POST /issue/bulkfetch` takes at most 100 issues when `comment` is asked for. */
export const BULK_FETCH_SIZE = 100;
/** Parallel follow-up requests (truncated threads, moved issues). */
const CONCURRENCY = 4;

export interface CommentDto {
  id?: string;
  author?: {
    accountId?: string;
    displayName?: string;
    avatarUrls?: Record<string, string>;
  };
  body?: unknown;
  created?: string | Date;
  updated?: string | Date;
}

/** The fields an issue's details are read with. */
const DETAIL_FIELDS = ['description', 'comment', 'attachment'];

/**
 * What opening an issue reads: its details plus its own fields, so the row
 * (status, assignee, …) is as fresh as the panel. `extraFields` are the
 * custom fields kept in `raw` (test steps, sprint).
 */
const readFields = (extraFields: string[]) => [
  ...DETAIL_FIELDS,
  ...ISSUE_FIELDS,
  ...extraFields,
];

/** The issue's row, without the detail fields, so `raw` stays as lists store it. */
function issueRowOf(issue: BulkIssueDto) {
  const fields = { ...((issue.fields ?? {}) as Record<string, unknown>) };
  for (const field of DETAIL_FIELDS) delete fields[field];
  return toIssueRow({ ...issue, fields }) ?? undefined;
}

/** One entry of the `attachment` field (metadata; no content). */
export interface AttachmentDto {
  id?: string | number;
  filename?: string;
  mimeType?: string;
  size?: number;
  author?: { displayName?: string };
  created?: string | Date;
}

/** The `comment` field as issue reads and searches return it inline. */
export interface CommentPageDto {
  comments?: CommentDto[];
  total?: number;
  startAt?: number;
}

const time = (value: string | Date | undefined) => {
  const at = value ? Date.parse(String(value)) : NaN;
  return Number.isNaN(at) ? 0 : at;
};

export function toCommentRow(
  issueKey: string,
  comment: CommentDto,
): IssueCommentRow | null {
  if (!comment.id) return null;
  const author = comment.author;
  const created = time(comment.created);
  return {
    id: comment.id,
    issue_key: issueKey,
    author_id: author?.accountId ?? null,
    author_name: author?.displayName ?? author?.accountId ?? null,
    author_avatar: author?.avatarUrls?.['48x48'] ?? null,
    body_md: adfMarkdown(comment.body),
    created_at: created,
    updated_at: time(comment.updated) || created,
  };
}

export function toAttachmentRow(
  issueKey: string,
  dto: AttachmentDto,
): IssueAttachmentRow | null {
  // Ids are numeric in Jira; anything else never reaches the protocol.
  const id = dto.id === undefined ? '' : String(dto.id);
  if (!/^\d+$/.test(id) || !dto.filename) return null;
  return {
    id,
    issue_key: issueKey,
    filename: dto.filename,
    mime_type: (dto.mimeType ?? '').toLowerCase(),
    size: Number.isFinite(dto.size) ? (dto.size as number) : 0,
    author: dto.author?.displayName ?? null,
    created_at: time(dto.created),
  };
}

const attachmentRows = (key: string, field: unknown) =>
  (Array.isArray(field) ? (field as AttachmentDto[]) : [])
    .map((dto) => toAttachmentRow(key, dto))
    .filter((row): row is IssueAttachmentRow => row !== null);

/**
 * True when an inline comment page holds only part of the thread: Jira says
 * there are more than it returned.
 */
export function isTruncated(page: CommentPageDto | undefined) {
  const returned = page?.comments?.length ?? 0;
  return (page?.total ?? returned) > returned;
}

/** The comments after the first `startAt`, oldest first, up to the cap. */
async function fetchCommentsFrom(
  client: JiraClient,
  key: string,
  startAt: number,
): Promise<CommentDto[]> {
  const comments: CommentDto[] = [];
  for (;;) {
    const page = await client.issueComments.getComments({
      issueIdOrKey: key,
      orderBy: 'created',
      startAt,
      maxResults: PAGE_SIZE,
    });
    const batch = (page.comments ?? []) as CommentDto[];
    comments.push(...batch);
    startAt += batch.length;
    const total = page.total ?? startAt;
    if (batch.length === 0 || startAt >= total || startAt >= MAX_COMMENTS)
      return comments;
  }
}

/**
 * The whole thread from an inline comment page: the inline comments, plus the
 * rest fetched only when the page was truncated. Filed under `fileAs`.
 */
export async function completeThread(
  client: JiraClient,
  key: string,
  page: CommentPageDto | undefined,
  fileAs = key,
): Promise<IssueCommentRow[]> {
  const inline = page?.comments ?? [];
  const rest = isTruncated(page)
    ? await fetchCommentsFrom(client, key, inline.length)
    : [];
  const byId = new Map<string, IssueCommentRow>();
  for (const dto of [...inline, ...rest]) {
    const row = toCommentRow(fileAs, dto);
    if (row) byId.set(row.id, row);
  }
  return [...byId.values()].sort(
    (a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id),
  );
}

/** One issue's description and its whole comment thread, as Markdown. */
export async function fetchIssueDetails(
  client: JiraClient,
  key: string,
  extraFields: string[] = [],
): Promise<IssueDetailsRow> {
  const issue = await client.issues.getIssue({
    issueIdOrKey: key,
    fields: readFields(extraFields),
  });
  const fields = fieldsOf(issue);
  // A moved issue answers under its new key; the thread is filed under the
  // key it was asked for, which is what the reader asked about.
  const comments = await completeThread(
    client,
    issue.key ?? key,
    fields.comment,
    key,
  );
  return {
    key,
    description_md: adfMarkdown(fields.description ?? null),
    comments,
    attachments: attachmentRows(key, fields.attachment),
    issue: issueRowOf(issue),
  };
}

export interface BulkIssueDto {
  id?: string;
  key?: string;
  fields?: unknown;
}

/** Splits keys into `POST /issue/bulkfetch` batches. */
export function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

/**
 * Details for many issues: one `POST /issue/bulkfetch` per 100 keys (the
 * description and inline comments), then `getComments` only for truncated
 * threads. A key bulkfetch didn't answer (moved, deleted, no access, or a
 * retriable error) falls back to a single read, whose error is that key's.
 */
export async function fetchIssueDetailsBatch(
  client: JiraClient,
  keys: string[],
  extraFields: string[] = [],
): Promise<Map<string, IssueDetailsRow | Error>> {
  const results = new Map<string, IssueDetailsRow | Error>();
  for (const batch of chunk([...new Set(keys)], BULK_FETCH_SIZE)) {
    const response = await client.issues.bulkFetchIssues({
      issueIdsOrKeys: batch,
      fields: readFields(extraFields),
    });
    const answered = new Map<string, BulkIssueDto>();
    for (const issue of (response.issues ?? []) as BulkIssueDto[]) {
      if (issue.key) answered.set(issue.key, issue);
    }
    await mapLimit(batch, CONCURRENCY, async (key) => {
      try {
        const issue = answered.get(key);
        results.set(
          key,
          issue
            ? detailsFromIssue(key, issue, await threadOf(client, key, issue))
            : await fetchIssueDetails(client, key, extraFields),
        );
      } catch (error) {
        results.set(
          key,
          error instanceof Error ? error : new Error(String(error)),
        );
      }
    });
  }
  return results;
}

function fieldsOf(issue: { fields?: unknown }) {
  return (issue.fields ?? {}) as {
    description?: unknown;
    comment?: CommentPageDto;
    attachment?: unknown;
  };
}

function threadOf(client: JiraClient, key: string, issue: BulkIssueDto) {
  return completeThread(client, key, fieldsOf(issue).comment);
}

/** An issue read with the detail fields → its details row. */
export function detailsFromIssue(
  key: string,
  issue: BulkIssueDto,
  comments: IssueCommentRow[],
): IssueDetailsRow {
  const fields = fieldsOf(issue);
  return {
    key,
    description_md: adfMarkdown(fields.description ?? null),
    comments,
    attachments: attachmentRows(key, fields.attachment),
    issue: issueRowOf(issue),
  };
}

/**
 * The links attached to an issue in Jira (`GET /issue/{key}/remotelink`):
 * Confluence pages, design files, web links. Only http(s) ones, in Jira's
 * order. Read raw: Jira's payload varies with the app that made the link.
 */
export async function fetchRemoteLinks(
  client: JiraClient,
  key: string,
): Promise<IssueRemoteLinkRow[]> {
  const response = await client.sendRequest<unknown>({
    url: `/rest/api/3/issue/${encodeURIComponent(key)}/remotelink`,
  });
  const rows: IssueRemoteLinkRow[] = [];
  for (const link of Array.isArray(response) ? response : []) {
    const dto = link as {
      id?: number | string;
      object?: { url?: unknown; title?: unknown };
    };
    const url = typeof dto.object?.url === 'string' ? dto.object.url : '';
    if (dto.id === undefined || !/^https?:\/\//i.test(url)) continue;
    const title = dto.object?.title;
    rows.push({
      id: String(dto.id),
      issue_key: key,
      url,
      title: typeof title === 'string' ? title.trim() : '',
      position: rows.length,
    });
  }
  return rows;
}
