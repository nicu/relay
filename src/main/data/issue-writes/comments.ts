// Comments go to Jira through the outbox: undo cancels the queued op, or
// deletes the comment once Jira has it.

import type { MutationParams } from '../../../shared/data/mutations';
import type { AdfDoc } from '../../../shared/rich-text';
import type {
  CommentAddPayload,
  CommentEditPayload,
} from '../../sync/ops/comments';
import { revertOutboxWrite } from '../undo';
import { attachHeld, detachFiles, type AttachedFile } from './attachments';
import {
  richText,
  type IssueMutations,
  type IssueWriteContext,
} from './context';

/** A stored ADF document (JSON), or undefined. */
const parseAdf = (json: string | null | undefined): AdfDoc | undefined => {
  try {
    return json ? (JSON.parse(json) as AdfDoc) : undefined;
  } catch {
    return undefined;
  }
};

// A comment's text as Jira will keep it.
const commentText = (body: string | AdfDoc) => {
  const text = richText(body);
  if (!text) throw new Error('A comment needs some text.');
  return text;
};

export function commentMutations(
  deps: IssueWriteContext,
): Pick<
  IssueMutations,
  'issueCommentAdd' | 'issueCommentEdit' | 'issueCommentDelete'
> {
  const newComment = ({ key, body }: MutationParams<'issueCommentAdd'>) => {
    const text = richText(body);
    if (!text) throw new Error('A comment needs some text.');
    const payload: CommentAddPayload = { ...text, author: deps.me() };
    return {
      issueKey: key.trim().toUpperCase(),
      target: `local:${deps.newId()}`,
      payload,
    };
  };
  const queueComment = (
    comment: ReturnType<typeof newComment>,
    files?: AttachedFile[],
  ) => {
    attachHeld(deps, comment.issueKey, comment.payload.adf, files);
    return deps.outbox.enqueue({
      ...comment,
      kind: 'comment.add',
      base: null,
      origin: 'app',
    });
  };
  // A stored comment. A window may still name a posted one by the local id
  // it had: it's Jira's now.
  const storedComment = (key: string, id: string) => {
    const jiraId = deps.outbox.jiraId(id);
    const row =
      deps.issueDetails.commentRow(id) ??
      (jiraId ? deps.issueDetails.commentRow(jiraId) : null);
    if (!row || row.issue_key !== key.trim().toUpperCase())
      throw new Error('That comment isn’t stored.');
    return row;
  };
  const queueCommentEdit = (
    issueKey: string,
    id: string,
    text: CommentEditPayload,
    files?: AttachedFile[],
  ) => {
    attachHeld(deps, issueKey, text.adf, files);
    return deps.outbox.enqueue({
      issueKey,
      kind: 'comment.edit',
      target: id,
      payload: text,
      base: null,
      origin: 'app',
    });
  };
  const queueCommentDelete = (issueKey: string, id: string) =>
    deps.outbox.enqueue({
      issueKey,
      kind: 'comment.delete',
      target: id,
      payload: null,
      base: null,
      origin: 'app',
    });

  return {
    issueCommentAdd: {
      run: (params) => void queueComment(newComment(params)),
      undoable: (params) => {
        // Made once, so redo posts the same local comment again.
        const comment = newComment(params);
        let op: number | null = null;
        // The files it attached go with it.
        const files: AttachedFile[] = [];
        return {
          label: `Comment on ${comment.issueKey}`,
          done: `Commented on ${comment.issueKey}`,
          capture: () =>
            revertOutboxWrite(() => detachFiles(deps, files), {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Jira has it (or is taking it): delete it there too. A delete
              // queued behind a push in flight follows Jira's id once known.
              queueInverse: () => {
                const id = deps.outbox.jiraId(comment.target) ?? comment.target;
                deps.outbox.enqueue({
                  issueKey: comment.issueKey,
                  kind: 'comment.delete',
                  target: id,
                  payload: null,
                  base: null,
                  origin: 'app',
                });
              },
            }),
          apply: () => {
            op = queueComment(comment, files);
          },
        };
      },
    },
    issueCommentEdit: {
      run: ({ key, id, body }) => {
        const row = storedComment(key, id);
        queueCommentEdit(row.issue_key, row.id, commentText(body));
      },
      undoable: ({ key, id, body }) => {
        const row = storedComment(key, id);
        const text = commentText(body);
        if (text.body === row.body_md) return null;
        const files: AttachedFile[] = [];
        return {
          label: `Edit comment on ${row.issue_key}`,
          done: `Edited comment on ${row.issue_key}`,
          capture: () => {
            const now = storedComment(key, id);
            const before: CommentEditPayload = {
              body: now.body_md,
              adf: parseAdf(now.body_adf),
            };
            return () => {
              queueCommentEdit(row.issue_key, row.id, before);
              detachFiles(deps, files);
            };
          },
          apply: () =>
            void queueCommentEdit(row.issue_key, row.id, text, files),
        };
      },
    },
    issueCommentDelete: {
      run: ({ key, id }) => {
        const row = storedComment(key, id);
        queueCommentDelete(row.issue_key, row.id);
      },
      undoable: ({ key, id }) => {
        const row = storedComment(key, id);
        let op: number | null = null;
        return {
          label: `Delete comment on ${row.issue_key}`,
          done: `Deleted comment on ${row.issue_key}`,
          capture: () =>
            revertOutboxWrite(() => undefined, {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Gone from Jira: post the same text again (a new comment).
              queueInverse: () =>
                void queueComment({
                  issueKey: row.issue_key,
                  target: `local:${deps.newId()}`,
                  payload: {
                    body: row.body_md,
                    adf: parseAdf(row.body_adf),
                    author: deps.me(),
                  },
                }),
            }),
          apply: () => {
            op = queueCommentDelete(row.issue_key, row.id);
          },
        };
      },
    },
  };
}
