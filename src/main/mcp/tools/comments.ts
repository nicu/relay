// Comment tools: Markdown bodies, the user's own comments only. On a draft
// issue add_comment runs at once and waits with the draft.

import { z } from 'zod';
import type { IssueDetails } from '../../../shared/data/queries';
import { quote } from '../../../shared/issue-choices';
import type { McpToolDef } from '../types';
import { details, me, write } from './issue-helpers';
import { ISSUE_MUTATIONS } from '../../../shared/features/issues/operations';
import {
  fieldsOf,
  issueKey,
  madeByRun,
  tool,
  type McpToolDeps,
} from './shared';

const markdown = (what: string) =>
  z.string().min(1).describe(`${what}, as Markdown.`);

const commentId = z
  .string()
  .min(1)
  .describe('The comment id, as get_issue lists it.');

/** One of the user's own comments on the issue. */
function ownComment(deps: McpToolDeps, issue: IssueDetails, id: string) {
  const comment = issue.comments.find((c) => c.id === id);
  if (!comment) {
    throw new Error(
      `No comment ${id} on ${issue.issue.key}. get_issue lists its comments with their ids.`,
    );
  }
  if (comment.author?.id !== me(deps).id)
    throw new Error('Only your own comments can be changed or deleted.');
  return comment;
}

export function commentTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'add_comment',
      calls: ['issueCommentAdd'],
      // Any caller on a draft; on others it needs write mode (in `write`).
      description:
        'Comments on an issue as the user. Shows in the app at once and syncs to Jira in the background. May wait for approval; on a draft issue (D-1, D-2…) it waits with the draft and is posted after it is created.',
      input: fieldsOf(ISSUE_MUTATIONS.issueCommentAdd, {
        key: issueKey,
        body: markdown('The comment'),
      }),
      run: ({ key, body }, caller) => {
        const issue = details(deps, key);
        const { key: upper } = issue.issue;
        const before = new Set(issue.comments.map((c) => c.id));
        return write(
          deps,
          caller,
          {
            tool: 'add_comment',
            args: { key: upper, body },
            call: { mutation: 'issueCommentAdd', params: { key: upper, body } },
            summary: `Comment on ${upper}: ${quote(body)}`,
          },
          () => ({
            key: upper,
            comment: details(deps, upper).comments.find(
              (c) => !before.has(c.id),
            ),
          }),
          (local) => {
            const made = local.comment as { id?: string } | undefined;
            return made?.id ? `comment:${made.id}` : undefined;
          },
        );
      },
    }),

    tool({
      name: 'edit_comment',
      calls: ['issueCommentEdit'],
      description:
        "Replaces the text of one of the user's own comments. Changes the app at once and syncs to Jira in the background. May wait for approval.",
      input: fieldsOf(ISSUE_MUTATIONS.issueCommentEdit, {
        key: issueKey,
        id: commentId,
        body: markdown('The new text'),
      }),
      run: ({ key, id, body }, caller) => {
        const issue = details(deps, key);
        const { key: upper } = issue.issue;
        const own = ownComment(deps, issue, id);
        return write(
          deps,
          caller,
          {
            ownedByRun: madeByRun(deps, caller, `comment:${id}`, own.pending),
            tool: 'edit_comment',
            args: { key: upper, id, body },
            call: {
              mutation: 'issueCommentEdit',
              params: { key: upper, id, body },
            },
            summary: `Edit your comment on ${upper} to ${quote(body)}`,
          },
          () => ({
            key: upper,
            comment: details(deps, upper).comments.find((c) => c.id === id),
          }),
        );
      },
    }),

    tool({
      name: 'delete_comment',
      calls: ['issueCommentDelete'],
      description:
        "Deletes one of the user's own comments. Gone from the app at once; deleted in Jira in the background. May wait for approval.",
      input: fieldsOf(ISSUE_MUTATIONS.issueCommentDelete, {
        key: issueKey,
        id: commentId,
      }),
      run: ({ key, id }, caller) => {
        const issue = details(deps, key);
        const { key: upper } = issue.issue;
        const comment = ownComment(deps, issue, id);
        return write(
          deps,
          caller,
          {
            ownedByRun: madeByRun(
              deps,
              caller,
              `comment:${id}`,
              comment.pending,
            ),
            tool: 'delete_comment',
            args: { key: upper, id },
            call: {
              mutation: 'issueCommentDelete',
              params: { key: upper, id },
            },
            summary: `Delete your comment on ${upper}: ${quote(comment.body)}`,
          },
          () => ({ key: upper, id }),
        );
      },
    }),
  ];
}
