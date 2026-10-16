// Comment writes, for the outbox (sync/outbox.ts). Bodies arrive as Markdown
// and leave as ADF; Jira's answer comes back as a stored comment row.

import type { IssueCommentRow } from '../db/issue-details';
import type { JiraClient } from './client';
import { toCommentRow, type CommentDto } from './issue-details';
import { markdownAdf } from './markdown-adf';

/** How many of the newest comments are searched for one the app may have posted. */
const RECENT = 50;

export async function addComment(
  client: JiraClient,
  key: string,
  body: string,
): Promise<IssueCommentRow> {
  const dto = (await client.issueComments.addComment({
    issueIdOrKey: key,
    body: markdownAdf(body),
  })) as CommentDto;
  const row = toCommentRow(key, dto);
  if (!row) throw new Error('Jira took the comment but returned no id.');
  return row;
}

/** Replaces a comment's body (Markdown → ADF). */
export async function updateComment(
  client: JiraClient,
  key: string,
  id: string,
  body: string,
): Promise<void> {
  await client.issueComments.updateComment({
    issueIdOrKey: key,
    id,
    body: { body: markdownAdf(body) },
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
