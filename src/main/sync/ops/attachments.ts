// `attachment.add` and `attachment.delete`: files on an issue.

import { isApiError } from 'jira.js';
import type { JiraAccount } from '../../../shared/jira-connection';
import { transaction } from '../../db/database';
import type { IssueAttachmentRow } from '../../db/issue-details';
import type { OutboxOp } from '../../db/outbox';
import {
  deleteAttachment,
  uploadAttachment,
} from '../../jira/attachment-writes';
import { toAttachmentRow, type AttachmentDto } from '../../jira/issue-details';
import { CLOCK_SKEW } from './shared';
import type { KindImpl, OpContext } from './types';

/** An `attachment.add` op's payload: the file as the Attachments list shows it. */
export interface AttachmentAddPayload {
  name: string;
  type: string;
  size: number;
  author: JiraAccount | null;
}

/** A file added in the app, as the Attachments list shows it. */
const localAttachment = (op: OutboxOp): IssueAttachmentRow => {
  const payload = op.payload as AttachmentAddPayload;
  return {
    id: op.target,
    issue_key: op.issueKey,
    filename: payload.name,
    mime_type: payload.type,
    size: payload.size,
    author: payload.author?.name ?? null,
    created_at: op.createdAt,
  };
};

export function attachmentKinds(
  ctx: OpContext,
): Record<'attachment.add' | 'attachment.delete', KindImpl> {
  const { db, issueDetails, outbox, files } = ctx;
  const settleAttachment = (op: OutboxOp, dto: AttachmentDto) => {
    const row = toAttachmentRow(op.issueKey, dto);
    if (!row) throw new Error('Jira took the file but returned no id.');
    transaction(db, () => {
      issueDetails.removeAttachment(op.target);
      issueDetails.putAttachment(row);
      outbox.mapId(op.target, row.id);
      outbox.remove(op.id);
      outbox.retarget(op.issueKey, op.target, row.id);
      ctx.reapply([op.issueKey]);
    });
    files.settle(op.target, row.id, row.mime_type.startsWith('image/'));
  };

  return {
    'attachment.add': {
      label: (op) => `File: ${(op.payload as AttachmentAddPayload).name}`,
      apply: (op) => issueDetails.putAttachment(localAttachment(op)),
      revert: (op) => issueDetails.removeAttachment(op.target),
      push: async (client, op) => {
        const payload = op.payload as AttachmentAddPayload;
        const bytes = files.read(op.target);
        if (!bytes) throw new Error('The file is no longer on this computer.');
        const dto = await uploadAttachment(client, op.issueKey, {
          name: payload.name,
          type: payload.type,
          bytes,
        });
        settleAttachment(op, dto);
      },
      adopt: async (client, op) => {
        const payload = op.payload as AttachmentAddPayload;
        const issue = await client.issues.getIssue({
          issueIdOrKey: op.issueKey,
          fields: ['attachment'],
        });
        const found = (
          (issue.fields as { attachment?: AttachmentDto[] } | undefined)
            ?.attachment ?? []
        ).find(
          (file) =>
            file.filename === payload.name &&
            file.size === payload.size &&
            new Date(file.created ?? 0).getTime() >= op.createdAt - CLOCK_SKEW,
        );
        if (found) settleAttachment(op, found);
        return !!found;
      },
    },
    'attachment.delete': {
      label: (op) =>
        `File removed: ${(op.base as IssueAttachmentRow | null)?.filename ?? ''}`,
      apply: (op) => issueDetails.removeAttachment(op.target),
      revert: (op) => {
        const row = op.base as IssueAttachmentRow | null;
        if (row) issueDetails.putAttachment({ ...row, id: op.target });
      },
      push: async (client, op) => {
        try {
          await deleteAttachment(client, op.target);
        } catch (error) {
          if (!(isApiError(error) && error.status === 404)) throw error;
        }
        outbox.remove(op.id);
      },
    },
  };
}
