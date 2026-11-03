import { createDraftStore } from './draftStore';
import { sameRule } from '../../shared/rules/edit';
import type { Rule } from '../../shared/rules/model';

// Unsaved edits to rules, per rule id, kept in this window until Save or
// Restore (`draftStore`). The rule list's own switch owns `enabled`, so a
// draft never decides it.

const drafts = createDraftStore<Rule>();

/** An edit to a rule's draft: one undo step, or with `typing` one per run of keystrokes. */
export const editRuleDraft = drafts.edit;

/** Drops a rule's draft and its history (after Save, or Restore). */
export const clearRuleDraft = drafts.clear;

/** Steps a rule's draft back or forward; false when there was nothing to step. */
export const stepRuleDraft = drafts.step;

/** A draft as it stands, saved or not (a new rule's, before Create). */
export const draftOf = drafts.current;

/**
 * A rule's unsaved draft, if it differs from the saved rule; the saved
 * `enabled` always wins (the list's switch).
 */
export function ruleDraft(saved: Rule): Rule | undefined {
  const draft = drafts.current(saved.id);
  if (!draft || sameRule(draft, saved)) return undefined;
  return { ...draft, enabled: saved.enabled };
}

/** Re-renders when any draft changes. */
export const useRuleDrafts = drafts.use;
