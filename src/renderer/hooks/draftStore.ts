import {
  newEditHistory,
  recordEdit,
  stepEdit,
  type EditHistory,
} from './editHistory';
import { createLocalStore, useLocalStore } from './localStore';

// Unsaved edits per id (a rule, a recipe), kept in this window until Save or
// Restore: switching between them or pages never drops them. Each keeps the
// history of its edits, which ⌘Z / ⇧⌘Z step through (useLocalUndo).

interface Draft<T> {
  /** The draft now; `undefined`: as saved. */
  current: T | undefined;
  history: EditHistory<T | undefined>;
}

export interface DraftStore<T> {
  /** An edit to a draft: one undo step, or with `typing` one per run of keystrokes. */
  edit(id: string, value: T, typing?: boolean): void;
  /** Drops a draft and its history (after Save, or Restore). */
  clear(id: string): void;
  /** Steps a draft back or forward; false when there was nothing to step. */
  step(id: string, which: 'undo' | 'redo'): boolean;
  /** A draft as it stands, whether or not it differs from the saved one. */
  current(id: string): T | undefined;
  /** Re-renders when any draft changes. */
  use(): void;
}

export function createDraftStore<T>(): DraftStore<T> {
  const drafts = new Map<string, Draft<T>>();
  // Bumped on every change: the drafts themselves change in place.
  const version = createLocalStore(0);
  const changed = () => version.set(version.get() + 1);
  function useDrafts() {
    useLocalStore(version);
  }

  const entry = (id: string) => {
    let found = drafts.get(id);
    if (!found) {
      found = { current: undefined, history: newEditHistory() };
      drafts.set(id, found);
    }
    return found;
  };

  return {
    edit(id, value, typing = false) {
      const draft = entry(id);
      recordEdit(draft.history, draft.current, typing);
      draft.current = value;
      changed();
    },
    clear(id) {
      if (drafts.delete(id)) changed();
    },
    step(id, which) {
      const draft = drafts.get(id);
      if (!draft) return false;
      const step = stepEdit(draft.history, draft.current, which);
      if (!step) return false;
      draft.current = step.value;
      changed();
      return true;
    },
    current: (id) => drafts.get(id)?.current,
    use: useDrafts,
  };
}
