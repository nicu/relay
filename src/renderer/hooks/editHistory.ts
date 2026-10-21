/**
 * An editor's own undo steps, which ⌘Z / ⇧⌘Z step through while it has
 * focus (`useLocalUndo`): a rule's draft, a recipe being edited. Typing in
 * a field is one step per run of keystrokes.
 */
export interface EditHistory<T> {
  past: T[];
  future: T[];
  /** The last edit was typing: the next keystroke joins it. */
  typing: boolean;
}

export const newEditHistory = <T>(): EditHistory<T> => ({
  past: [],
  future: [],
  typing: false,
});

/** Records the value an edit replaces: one step, or with `typing` one per run. */
export function recordEdit<T>(
  history: EditHistory<T>,
  before: T,
  typing = false,
) {
  if (!(typing && history.typing)) history.past.push(before);
  history.future = [];
  history.typing = typing;
}

/** Steps back or forward from `now`: the value to show, or null with nothing to step. */
export function stepEdit<T>(
  history: EditHistory<T>,
  now: T,
  which: 'undo' | 'redo',
): { value: T } | null {
  const from = which === 'undo' ? history.past : history.future;
  const to = which === 'undo' ? history.future : history.past;
  if (from.length === 0) return null;
  to.push(now);
  history.typing = false;
  return { value: from.pop() as T };
}
