import {
  newEditHistory,
  recordEdit,
  stepEdit,
  type EditHistory,
} from './editHistory';
import { createLocalStore, useLocalStore } from './localStore';
import type { Rule } from '../../shared/rules/model';

// Unsaved edits to rules, per rule id, kept in this window until Save or
// Restore: switching rules or pages never drops them. Each rule keeps the
// history of its edits, which ⌘Z / ⇧⌘Z step through (useLocalUndo). The
// rule list's own switch owns `enabled`, so a draft never decides it.

interface Drafts {
  /** The draft now; `undefined`: as saved. */
  current: Rule | undefined;
  history: EditHistory<Rule | undefined>;
}

const drafts = new Map<string, Drafts>();
// Bumped on every change: the drafts themselves change in place.
const version = createLocalStore(0);
const changed = () => version.set(version.get() + 1);

const entry = (id: string) => {
  let found = drafts.get(id);
  if (!found) {
    found = { current: undefined, history: newEditHistory() };
    drafts.set(id, found);
  }
  return found;
};

/** An edit to a rule's draft: one undo step, or with `typing` one per run of keystrokes. */
export function editRuleDraft(id: string, rule: Rule, typing = false) {
  const draft = entry(id);
  recordEdit(draft.history, draft.current, typing);
  draft.current = rule;
  changed();
}

/** Drops a rule's draft and its history (after Save, or Restore). */
export function clearRuleDraft(id: string) {
  if (drafts.delete(id)) changed();
}

/** Steps a rule's draft back or forward; false when there was nothing to step. */
export function stepRuleDraft(id: string, which: 'undo' | 'redo') {
  const draft = drafts.get(id);
  if (!draft) return false;
  const step = stepEdit(draft.history, draft.current, which);
  if (!step) return false;
  draft.current = step.value;
  changed();
  return true;
}

/** A draft as it stands, saved or not (a new rule's, before Create). */
export const draftOf = (id: string) => drafts.get(id)?.current;

const comparable = (rule: Rule) => JSON.stringify({ ...rule, enabled: true });

/**
 * A rule's unsaved draft, if it differs from the saved rule; the saved
 * `enabled` always wins (the list's switch).
 */
export function ruleDraft(saved: Rule): Rule | undefined {
  const draft = drafts.get(saved.id)?.current;
  if (!draft || comparable(draft) === comparable(saved)) return undefined;
  return { ...draft, enabled: saved.enabled };
}

/**
 * A draft that would decide differently from the saved rule: one whose only
 * change is "Also apply to existing events" decides the same.
 */
export function decidingDraft(saved: Rule): Rule | undefined {
  const draft = ruleDraft(saved);
  const decisions = (rule: Rule) =>
    comparable({
      ...rule,
      options: { ...rule.options, applyToExisting: false },
    });
  return draft && decisions(draft) !== decisions(saved) ? draft : undefined;
}

/** Re-renders when any draft changes. */
export function useRuleDrafts() {
  useLocalStore(version);
}
