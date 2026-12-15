// Files on an issue: added, removed, and held in text being written until
// that text is saved.

import type { MutationParams } from '../../../shared/data/mutations';
import { isLocalAttachment } from '../../../shared/attachments';
import type { IssueAttachmentRow } from '../../db/issue-details';
import type { AttachmentAddPayload } from '../../sync/ops/attachments';
import type { HeldFile } from '../../sync/pending-files';
import { revertOutboxWrite } from '../undo';
import type { IssueMutations, IssueWriteContext } from './context';

/** A held file a save attached, and its op (null once it merged away). */
export interface AttachedFile {
  issueKey: string;
  target: string;
  file: HeldFile;
  op: number | null;
}

/** The largest file attached from the app. */
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

type QueuedFile = {
  issueKey: string;
  target: string;
  payload: AttachmentAddPayload;
};

const queueAttachment = (deps: IssueWriteContext, file: QueuedFile) =>
  deps.outbox.enqueue({
    ...file,
    kind: 'attachment.add',
    base: null,
    origin: 'app',
  });

/**
 * Attaches the held files a text being saved shows (pasted while it was
 * written), each before the text, so it uploads first; files pasted and
 * taken out again before saving never are. `into` collects them, for
 * undo to take back with the text.
 */
export function attachHeld(
  deps: IssueWriteContext,
  issueKey: string,
  doc: unknown,
  into?: AttachedFile[],
) {
  const ids = new Set<string>();
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const { type, attrs, content } = node as {
      type?: unknown;
      attrs?: { id?: unknown };
      content?: unknown;
    };
    if (type === 'media' && typeof attrs?.id === 'string') ids.add(attrs.id);
    if (Array.isArray(content)) content.forEach(walk);
  };
  walk(doc);
  for (const id of ids) {
    const file = isLocalAttachment(id) ? deps.files.take(id) : null;
    if (!file) continue;
    const op = queueAttachment(deps, {
      issueKey,
      target: id,
      payload: {
        name: file.name,
        type: file.type,
        size: file.size,
        author: deps.me(),
      },
    });
    into?.push({ issueKey, target: id, file, op });
  }
}

/**
 * Undoing a save takes back the files it attached: one Jira hasn't taken
 * is held again (redo attaches it anew), one it has is removed there.
 */
export function detachFiles(deps: IssueWriteContext, files: AttachedFile[]) {
  for (const { issueKey, target, file, op } of files.splice(0).reverse()) {
    // Held before its upload goes: a file no op or hold names is swept
    // from disk, and redo would attach one that's gone.
    deps.files.release(target, file);
    if (op !== null && deps.outbox.cancel(op)) continue;
    // Jira has it (or may): not held, removed there.
    deps.files.take(target);
    deps.outbox.enqueue({
      issueKey,
      kind: 'attachment.delete',
      target: deps.outbox.jiraId(target) ?? target,
      payload: null,
      base: null,
      origin: 'app',
    });
  }
}

export function attachmentMutations(
  deps: IssueWriteContext,
): Pick<
  IssueMutations,
  'issueAttachmentAdd' | 'issueAttachmentHold' | 'issueAttachmentRemove'
> {
  // A file added in the app: on disk under its local id, then queued.
  const newAttachment = (params: MutationParams<'issueAttachmentAdd'>) => {
    if (!isLocalAttachment(params.id)) throw new Error('Not a local file id.');
    if (params.data.byteLength === 0) throw new Error('The file is empty.');
    if (params.data.byteLength > MAX_UPLOAD_BYTES)
      throw new Error('Files up to 100 MB can be attached here.');
    const name = params.name.trim().replace(/[\\/]/g, '_') || 'file';
    const payload: AttachmentAddPayload = {
      name,
      type: params.type || 'application/octet-stream',
      size: params.data.byteLength,
      author: deps.me(),
    };
    return {
      issueKey: params.key.trim().toUpperCase(),
      target: params.id,
      payload,
    };
  };
  /**
   * A file on the issue as listed (Jira's, or one not uploaded yet). A window
   * may still name an uploaded file by the local id it had: it's Jira's now.
   */
  const storedFile = ({ key, id }: MutationParams<'issueAttachmentRemove'>) => {
    const jiraId = deps.outbox.jiraId(id);
    const row =
      deps.issueDetails.attachmentRow(id) ??
      (jiraId ? deps.issueDetails.attachmentRow(jiraId) : null);
    if (!row || row.issue_key !== key.trim().toUpperCase())
      throw new Error(`No such file on ${key}.`);
    return row;
  };
  /**
   * Removes it: Jira's through the outbox; one not uploaded yet is dropped,
   * its file kept on disk (held) so undo can attach it again.
   */
  const removeFile = (row: IssueAttachmentRow) => {
    if (isLocalAttachment(row.id)) {
      deps.files.release(row.id, {
        issueKey: row.issue_key,
        name: row.filename,
        type: row.mime_type,
        size: row.size,
      });
    }
    return deps.outbox.enqueue({
      issueKey: row.issue_key,
      kind: 'attachment.delete',
      target: row.id,
      payload: null,
      base: null,
      origin: 'app',
    });
  };

  return {
    issueAttachmentRemove: {
      run: (params) => void removeFile(storedFile(params)),
      undoable: (params) => {
        const file = storedFile(params);
        let op: number | null = null;
        return {
          label: `Remove ${file.filename} from ${file.issue_key}`,
          done: `Removed ${file.filename} from ${file.issue_key}`,
          capture: () =>
            revertOutboxWrite(() => undefined, {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Never sent: it's attached again, from disk. Gone from Jira
              // already: the app has no copy to send back.
              queueInverse: () => {
                const held = isLocalAttachment(file.id)
                  ? deps.files.take(file.id)
                  : null;
                if (!held) return;
                queueAttachment(deps, {
                  issueKey: file.issue_key,
                  target: file.id,
                  payload: {
                    name: held.name,
                    type: held.type,
                    size: held.size,
                    author: deps.me(),
                  },
                });
              },
            }),
          apply: () => {
            op = removeFile(file);
          },
        };
      },
    },
    issueAttachmentHold: {
      run: (params) => {
        const file = newAttachment(params);
        deps.files.hold(file.target, params.data, {
          issueKey: file.issueKey,
          name: file.payload.name,
          type: file.payload.type,
          size: file.payload.size,
        });
      },
    },
    issueAttachmentAdd: {
      run: (params) => {
        const file = newAttachment(params);
        deps.files.save(file.target, params.data);
        queueAttachment(deps, file);
      },
      undoable: (params) => {
        const file = newAttachment(params);
        // Redo uploads the same bytes again: they wait on disk while the
        // step is on the undo stack, so the stack holds no file's bytes.
        deps.files.keepForUndo(file.target, params.data);
        let op: number | null = null;
        return {
          label: `Attach ${file.payload.name} to ${file.issueKey}`,
          done: `Attached ${file.payload.name} to ${file.issueKey}`,
          capture: () =>
            revertOutboxWrite(() => undefined, {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Jira has it: remove it there too.
              queueInverse: () =>
                void deps.outbox.enqueue({
                  issueKey: file.issueKey,
                  kind: 'attachment.delete',
                  target: deps.outbox.jiraId(file.target) ?? file.target,
                  payload: null,
                  base: null,
                  origin: 'app',
                }),
            }),
          // On disk again each time: once Jira has it, its pending copy
          // goes (`settle`), so a redo after undo puts it back to upload.
          apply: () => {
            deps.files.restoreFromUndo(file.target);
            op = queueAttachment(deps, file);
          },
          release: () => deps.files.forgetUndo(file.target),
        };
      },
    },
  };
}
