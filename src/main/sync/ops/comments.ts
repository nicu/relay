// `comment.add`, `comment.edit` and `comment.delete`.

import { isApiError } from 'jira.js';
import type { JiraAccount } from '../../../shared/jira-connection';
import type { AdfDoc } from '../../../shared/rich-text';
import { transaction } from '../../db/database';
import type { IssueCommentRow } from '../../db/issue-details';
import type { OutboxOp } from '../../db/outbox';
import {
  addComment,
  deleteComment,
  recentComments,
  updateComment,
} from '../../jira/comments';
import { resolveMedia } from './media';
import { CLOCK_SKEW, excerpt } from './shared';
import type { KindImpl, OpContext } from './types';

/** A comment the app is adding: what its local row shows until Jira has it. */
export interface CommentAddPayload {
  /** As Markdown, for the local row (and finding it again in Jira). */
  body: string;
  /** As Jira takes it; absent on ops made before rich text was kept. */
  adf?: AdfDoc;
  author: JiraAccount | null;
}

/** A comment edit's new text (and, as `base`, the text it replaced). */
export interface CommentEditPayload {
  body: string;
  adf?: AdfDoc;
}

/** A stored comment's text, as an edit's `base`. */
export function commentText(row: IssueCommentRow | null): CommentEditPayload {
  let adf: AdfDoc | undefined;
  try {
    adf = row?.body_adf ? (JSON.parse(row.body_adf) as AdfDoc) : undefined;
  } catch {
    adf = undefined;
  }
  return { body: row?.body_md ?? '', adf };
}

/** The comment the app shows until Jira has it. */
const localComment = (op: OutboxOp): IssueCommentRow => {
  const payload = op.payload as CommentAddPayload;
  return {
    id: op.target,
    issue_key: op.issueKey,
    author_id: payload.author?.id ?? null,
    author_name: payload.author?.name ?? null,
    author_avatar: payload.author?.avatarUrl ?? null,
    body_md: payload.body,
    body_adf: payload.adf ? JSON.stringify(payload.adf) : null,
    created_at: op.createdAt,
    updated_at: op.createdAt,
  };
};

export function commentKinds(
  ctx: OpContext,
): Record<'comment.add' | 'comment.edit' | 'comment.delete', KindImpl> {
  const { db, issueDetails, outbox } = ctx;
  // A comment's text changed in place (`at`: when, for its "edited").
  const setCommentBody = (
    id: string,
    text: CommentEditPayload,
    at?: number,
  ) => {
    const row = issueDetails.commentRow(id);
    if (row) {
      issueDetails.putComment({
        ...row,
        body_md: text.body,
        body_adf: text.adf ? JSON.stringify(text.adf) : null,
        updated_at: at ?? row.updated_at,
      });
    }
  };
  // Jira has it: its row replaces the local one, and later ops follow it.
  const settleComment = (op: OutboxOp, row: IssueCommentRow) =>
    transaction(db, () => {
      issueDetails.removeComment(op.target);
      issueDetails.putComment(row);
      outbox.mapId(op.target, row.id);
      outbox.remove(op.id);
      outbox.retarget(op.issueKey, op.target, row.id);
      ctx.reapply([op.issueKey]);
    });

  return {
    'comment.add': {
      label: (op) =>
        `Comment: “${excerpt((op.payload as CommentAddPayload).body)}”`,
      apply: (op) => issueDetails.putComment(localComment(op)),
      revert: (op) => issueDetails.removeComment(op.target),
      push: async (client, op) => {
        const { body, adf } = op.payload as CommentAddPayload;
        settleComment(
          op,
          await addComment(
            client,
            op.issueKey,
            adf ? await resolveMedia(ctx, client, adf) : body,
          ),
        );
      },
      adopt: async (client, op) => {
        const { body, author } = op.payload as CommentAddPayload;
        const found = (await recentComments(client, op.issueKey)).find(
          (row) =>
            row.body_md === body &&
            (!author || row.author_id === author.id) &&
            row.created_at >= op.createdAt - CLOCK_SKEW,
        );
        if (found) settleComment(op, found);
        return !!found;
      },
    },
    'comment.edit': {
      label: (op) =>
        `Comment edited: “${excerpt((op.payload as { body: string }).body)}”`,
      apply: (op) =>
        setCommentBody(
          op.target,
          op.payload as CommentEditPayload,
          op.createdAt,
        ),
      revert: (op) => {
        const base = op.base as CommentEditPayload | null;
        if (base) setCommentBody(op.target, base);
      },
      push: async (client, op) => {
        const { body, adf } = op.payload as CommentEditPayload;
        await updateComment(
          client,
          op.issueKey,
          op.target,
          adf ? await resolveMedia(ctx, client, adf) : body,
        );
        outbox.remove(op.id);
      },
    },
    'comment.delete': {
      label: () => 'Comment deleted',
      apply: (op) => issueDetails.removeComment(op.target),
      revert: (op) => {
        const row = op.base as IssueCommentRow | null;
        if (row) issueDetails.putComment({ ...row, id: op.target });
      },
      push: async (client, op) => {
        try {
          await deleteComment(client, op.issueKey, op.target);
        } catch (error) {
          // Already gone is what we wanted.
          if (!(isApiError(error) && error.status === 404)) throw error;
        }
        outbox.remove(op.id);
      },
    },
  };
}
