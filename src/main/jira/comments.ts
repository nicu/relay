// Comment writes, for the outbox (sync/outbox.ts). Bodies arrive as Markdown
// and leave as ADF; Jira's answer comes back as a stored comment row.

import type { IssueCommentRow } from '../db/issue-details';
import type { JiraClient } from './client';
import { toCommentRow, type CommentDto } from './issue-details';
import { markdownAdf } from '../../shared/markdown-adf';
import type { AdfDoc } from '../../shared/rich-text';

/** How many of the newest comments are searched for one the app may have posted. */
const RECENT = 50;

/** Rich text as Jira takes it: ADF as is, Markdown converted. */
const asAdf = (body: string | AdfDoc) =>
  typeof body === 'string' ? markdownAdf(body) : body;

export async function addComment(
  client: JiraClient,
  key: string,
  body: string | AdfDoc,
): Promise<IssueCommentRow> {
  const dto = (await client.issueComments.addComment({
    issueIdOrKey: key,
    body: asAdf(body),
  } as never)) as CommentDto;
  const row = toCommentRow(key, dto);
  if (!row) throw new Error('Jira took the comment but returned no id.');
  return row;
}

/** Replaces a comment's body (Markdown → ADF). */
export async function updateComment(
  client: JiraClient,
  key: string,
  id: string,
  body: string | AdfDoc,
): Promise<void> {
  await client.issueComments.updateComment({
    issueIdOrKey: key,
    id,
    body: { body: asAdf(body) },
  } as never);
}

export async function deleteComment(
  client: JiraClient,
  key: string,
  id: string,
): Promise<void> {
  await client.issueComments.deleteComment({ issueIdOrKey: key, id });
}

/** The issue's newest comments as rows, newest first. */
export async function recentComments(
  client: JiraClient,
  key: string,
): Promise<IssueCommentRow[]> {
  const page = await client.issueComments.getComments({
    issueIdOrKey: key,
    orderBy: '-created',
    maxResults: RECENT,
  });
  return ((page.comments ?? []) as CommentDto[])
    .map((dto) => toCommentRow(key, dto))
    .filter((row): row is IssueCommentRow => row !== null);
}
