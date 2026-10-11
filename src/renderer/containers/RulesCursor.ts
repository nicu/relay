import { useSyncExternalStore } from 'react';

/**
 * Flow → Rules state shared by the list (main area), the editor (right
 * panel) and the window frame (`rules.edit` opens a rule from anywhere).
 */
export interface RulesCursor {
  /** The rule open in the editor. */
  current: string | null;
  /** Bumped to ask the editor to take focus (↵ in the list). */
  focusEditor: number;
}

let cursor: RulesCursor = { current: null, focusEditor: 0 };
const listeners = new Set<() => void>();

function set(next: Partial<RulesCursor>) {
  cursor = { ...cursor, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Which rule is open, and a way to change it. One per window. */
export function useRulesCursor() {
  const value = useSyncExternalStore(subscribe, () => cursor);
  return [value, set] as const;
}

/** Opens a rule in the editor (from outside React too). */
export function selectRule(id: string | null, focusEditor = false) {
  set({
    current: id,
    ...(focusEditor ? { focusEditor: cursor.focusEditor + 1 } : {}),
  });
}
