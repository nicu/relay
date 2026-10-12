import type { IssueCommentRow, IssueDetailsRow } from '../db/issue-details';
import { adfMarkdown } from './adf';
import type { JiraClient } from './client';

const PAGE_SIZE = 100;
/** Stops a runaway thread from paging forever. */
const MAX_COMMENTS = 2000;

interface CommentDto {
  id?: string;
  author?: {
    accountId?: string;
    displayName?: string;
    avatarUrls?: Record<string, string>;
  };
  body?: unknown;
  created?: string;
  updated?: string;
}

const time = (value: string | undefined) => {
  const at = value ? Date.parse(value) : NaN;
  return Number.isNaN(at) ? 0 : at;
};

function toCommentRow(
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

/** One issue's description and its whole comment thread, as Markdown. */
export async function fetchIssueDetails(
  client: JiraClient,
  key: string,
): Promise<IssueDetailsRow> {
  const issue = await client.issues.getIssue({
    issueIdOrKey: key,
    fields: ['description'],
  });
  const fields = (issue.fields ?? {}) as { description?: unknown };
  // A moved issue answers under its new key; the thread is filed under the
  // key it was asked for, which is what the reader asked about.
  const issueKey = issue.key ?? key;

  const comments: IssueCommentRow[] = [];
  let startAt = 0;
  for (;;) {
    const page = await client.issueComments.getComments({
      issueIdOrKey: issueKey,
      orderBy: 'created',
      startAt,
      maxResults: PAGE_SIZE,
    });
    const batch = (page.comments ?? []) as CommentDto[];
    for (const dto of batch) {
      const row = toCommentRow(key, dto);
      if (row) comments.push(row);
    }
    startAt += batch.length;
    const total = page.total ?? startAt;
    if (batch.length === 0 || startAt >= total || startAt >= MAX_COMMENTS)
      break;
  }
  comments.sort((a, b) => a.created_at - b.created_at);

  return {
    key,
    description_md: adfMarkdown(fields.description ?? null),
    comments,
  };
}
