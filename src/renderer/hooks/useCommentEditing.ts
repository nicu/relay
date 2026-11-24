import { createLocalStore, useLocalStore } from './localStore';

// The comment being edited in this window (`comments.edit`), if any: its
// thread entry draws the editor in place of its text.
const editing = createLocalStore<string | null>(null);

export function setCommentEditing(id: string | null) {
  editing.set(id);
}

/** The id of the comment being edited, or null. */
export function useCommentEditing() {
  return useLocalStore(editing);
}
