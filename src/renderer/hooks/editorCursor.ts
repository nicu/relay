import { createLocalStore, useLocalStore } from './localStore';

/**
 * A list page's cursor shared by the list (main area), its editor (right
 * panel) and the window (`automation.edit { kind: 'rule', id }`, `automation.edit { kind: 'skill', id }` open one from
 * anywhere): the Rules page (`useRulesCursor`), Skills (`useSkillsCursor`).
 */
export interface EditorCursor {
  /** The item open in the editor. */
  current: string | null;
  /** Bumped to ask the editor to take focus (↵ in the list, a new item). */
  focusEditor: number;
}

/** One page's cursor, one per window: a hook to read it and `select`. */
export function createEditorCursor() {
  const cursor = createLocalStore<EditorCursor>({
    current: null,
    focusEditor: 0,
  });
  return {
    /** Which item is open. */
    use: () => useLocalStore(cursor),
    /** Which item is open, read now (from outside React too). */
    current: () => cursor.get().current,
    /** Opens an item in the editor (from outside React too). */
    select(id: string | null, focusEditor = false) {
      const now = cursor.get();
      cursor.set({
        current: id,
        focusEditor: focusEditor ? now.focusEditor + 1 : now.focusEditor,
      });
    },
  };
}
