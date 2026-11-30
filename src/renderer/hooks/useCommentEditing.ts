import type { IssueComment } from '../../shared/data/models';
import type { RichNode } from '../../shared/rich-text';
import { createLocalStore, useLocalStore } from './localStore';

// The comment being edited in this window (`comments.edit`), if any: its
// thread entry draws the editor in place of its text. A comment written here
// is opened by its local id until Jira's copy replaces it; the edit follows
// it there (`localId`), its draft kept here as the copy's row draws anew.
const editing = createLocalStore<string | null>(null);
let held: { id: string; draft: RichNode } | null = null;

export function setCommentEditing(id: string | null) {
  held = null;
  editing.set(id);
}

/** Whether this comment is the one being edited. */
export function useCommentEditing(comment: IssueComment | null): boolean {
  const id = useLocalStore(editing);
  return !!comment && !!id && (id === comment.id || id === comment.localId);
}

/** Keeps what's typed in the comment being edited. */
export function holdCommentDraft(draft: RichNode) {
  const id = editing.get();
  if (id) held = { id, draft };
}

/** What was typed in the comment being edited, before its row drew anew. */
export function heldCommentDraft(): RichNode | null {
  return held && held.id === editing.get() ? held.draft : null;
}
