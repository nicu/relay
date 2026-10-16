import { useSyncExternalStore } from 'react';

// The comment being edited in this window (`comment.edit`), if any: its
// thread entry draws the editor in place of its text.
let editing: string | null = null;
const listeners = new Set<() => void>();

export function setCommentEditing(id: string | null) {
  if (id === editing) return;
  editing = id;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The id of the comment being edited, or null. */
export function useCommentEditing() {
  return useSyncExternalStore(subscribe, () => editing);
}
