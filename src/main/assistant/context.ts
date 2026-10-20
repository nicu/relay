// The issue as the Assistant's prompt sees it, gathered in main from local
// data (the worker has no database). Trimmed for a small model's context.

import type { Queries } from '../data/queries';
import type { IssueContext } from './protocol';

const DESCRIPTION_MAX = 4000;
const COMMENT_MAX = 800;
const COMMENTS = 6;

/** Cuts `text` to `max` characters, saying so. */
export function trimText(text: string, max: number) {
  const clean = text.trim();
  return clean.length <= max ? clean : `${clean.slice(0, max)}\n… (cut)`;
}

/** The issue's fields, description and latest comments; null when the app doesn't hold it. */
export function gatherIssueContext(
  queries: Queries,
  key: string,
): IssueContext | null {
  const details = queries.issueDetails({ key }).data;
  if (!details) return null;
  const { issue } = details;
  const parent = issue.parent ?? issue.epic;
  return {
    key: issue.key,
    summary: issue.summary,
    type: issue.type,
    status: issue.status.name,
    parent: parent ? `${parent.key} ${parent.summary}` : undefined,
    labels: details.labels,
    description: trimText(details.description ?? '', DESCRIPTION_MAX),
    comments: details.comments
      .filter((comment) => comment.body.trim())
      .slice(-COMMENTS)
      .map((comment) => ({
        author: comment.author?.name ?? 'Someone',
        at: comment.createdAt,
        body: trimText(comment.body, COMMENT_MAX),
      })),
  };
}
