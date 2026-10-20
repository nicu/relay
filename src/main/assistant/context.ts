// The issue as the Assistant's prompt sees it, gathered in main from local
// data (the worker has no database). Trimmed for a small model's context.
// Which parts go in is the conversation's context chips, narrowed by the
// recipe's reads.

import type { ContextPart } from '../../shared/conversations';
import type { Queries } from '../data/queries';
import type { IssueContext } from './protocol';

const DESCRIPTION_MAX = 4000;
const COMMENT_MAX = 800;
const COMMENTS = 6;
const FIELD_MAX = 3000;
const EPIC_MAX = 1500;

/** Cuts `text` to `max` characters, saying so. */
export function trimText(text: string, max: number) {
  const clean = text.trim();
  return clean.length <= max ? clean : `${clean.slice(0, max)}\n… (cut)`;
}

/**
 * The issue's fields, and of `parts` its description (`issue`), latest
 * comments, rich-text fields and epic; null when the app doesn't hold it.
 */
export function gatherIssueContext(
  queries: Pick<Queries, 'issueDetails' | 'issueRichFields'>,
  key: string,
  parts: ContextPart[] = ['issue', 'comments'],
): IssueContext | null {
  const details = queries.issueDetails({ key }).data;
  if (!details) return null;
  const { issue } = details;
  const parent = issue.parent ?? issue.epic;
  const context: IssueContext = {
    key: issue.key,
    summary: issue.summary,
    type: issue.type,
    status: issue.status.name,
    parent: parent ? `${parent.key} ${parent.summary}` : undefined,
    labels: details.labels,
    components: details.components,
    description: parts.includes('issue')
      ? trimText(details.description ?? '', DESCRIPTION_MAX)
      : '',
    comments: parts.includes('comments')
      ? details.comments
          .filter((comment) => comment.body.trim())
          .slice(-COMMENTS)
          .map((comment) => ({
            author: comment.author?.name ?? 'Someone',
            at: comment.createdAt,
            body: trimText(comment.body, COMMENT_MAX),
          }))
      : [],
    fields: parts.includes('fields')
      ? queries
          .issueRichFields({ key })
          .data.filter((field) => field.text?.trim())
          .map((field) => ({
            name: field.name,
            text: trimText(field.text ?? '', FIELD_MAX),
          }))
      : [],
  };
  if (parts.includes('epic') && parent) {
    const epic = queries.issueDetails({ key: parent.key }).data;
    context.epic = {
      key: parent.key,
      summary: epic?.issue.summary ?? parent.summary,
      description: trimText(epic?.description ?? '', EPIC_MAX),
    };
  }
  return context;
}
