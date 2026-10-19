import { createLocalStore, useLocalStore } from './localStore';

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

const cursor = createLocalStore<RulesCursor>({ current: null, focusEditor: 0 });

function set(next: Partial<RulesCursor>) {
  cursor.set({ ...cursor.get(), ...next });
}

/** Which rule is open, and a way to change it. One per window. */
export function useRulesCursor() {
  return [useLocalStore(cursor), set] as const;
}

/** Opens a rule in the editor (from outside React too). */
export function selectRule(id: string | null, focusEditor = false) {
  set({
    current: id,
    ...(focusEditor ? { focusEditor: cursor.get().focusEditor + 1 } : {}),
  });
}
