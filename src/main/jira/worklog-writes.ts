// Worklog writes, for the outbox (sync/outbox.ts): the user's own time,
// started at a local time, with a plain-text comment.

import type { JiraClient } from './client';
import { markdownAdf } from '../../shared/markdown-adf';
import type { WorklogDto } from './worklogs';

/** What a worklog says, as the app keeps it. */
export interface WorklogFields {
  startedAt: number;
  seconds: number;
  comment?: string | null;
}

/** Jira's timestamp: local time with its offset, `2026-10-16T09:00:00.000+0300`. */
export function jiraTime(at: number) {
  const date = new Date(at);
  const pad = (n: number, width = 2) =>
    String(Math.abs(n)).padStart(width, '0');
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `.${pad(date.getMilliseconds(), 3)}${sign}${pad(Math.trunc(offset / 60))}${pad(offset % 60)}`
  );
}

/** A worklog as Jira takes it: on its own, or added with a move. */
export const worklogBody = (fields: WorklogFields) => ({
  started: jiraTime(fields.startedAt),
  timeSpentSeconds: fields.seconds,
  // An empty comment is left out: Jira refuses an empty document.
  ...(fields.comment?.trim() ? { comment: markdownAdf(fields.comment) } : {}),
});

export async function addWorklog(
  client: JiraClient,
  key: string,
  fields: WorklogFields,
): Promise<WorklogDto> {
  return (await client.issueWorklogs.addWorklog({
    issueIdOrKey: key,
    ...worklogBody(fields),
  } as never)) as WorklogDto;
}

export async function updateWorklog(
  client: JiraClient,
  key: string,
  id: string,
  fields: WorklogFields,
): Promise<void> {
  await client.issueWorklogs.updateWorklog({
    issueIdOrKey: key,
    id,
    body: worklogBody(fields),
  } as never);
}

export async function deleteWorklog(
  client: JiraClient,
  key: string,
  id: string,
): Promise<void> {
  await client.issueWorklogs.deleteWorklog({ issueIdOrKey: key, id });
}

/** The issue's worklogs started from `since` on (one page). */
export async function worklogsSince(
  client: JiraClient,
  key: string,
  since: number,
): Promise<WorklogDto[]> {
  const page = await client.issueWorklogs.getIssueWorklog({
    issueIdOrKey: key,
    startedAfter: since,
    maxResults: 100,
  });
  return (page.worklogs ?? []) as WorklogDto[];
}
