import { useSyncExternalStore } from 'react';
import type { Rule } from '../../shared/rules/model';

// Unsaved edits to rules, per rule id, kept in this window until Save or
// Restore: switching rules or pages never drops them. Each rule keeps the
// history of its edits, which ⌘Z / ⇧⌘Z step through (useLocalUndo). The
// rule list's own switch owns `enabled`, so a draft never decides it.

interface Drafts {
  /** The draft now; `undefined`: as saved. */
  current: Rule | undefined;
  past: (Rule | undefined)[];
  future: (Rule | undefined)[];
  /** The last edit was typing in a field: the next keystroke joins it. */
  typing: boolean;
}

const drafts = new Map<string, Drafts>();
const listeners = new Set<() => void>();
let version = 0;

function changed() {
  version++;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const entry = (id: string) => {
  let found = drafts.get(id);
  if (!found) {
    found = { current: undefined, past: [], future: [], typing: false };
    drafts.set(id, found);
  }
  return found;
};

/** An edit to a rule's draft: one undo step, or with `typing` one per run of keystrokes. */
export function editRuleDraft(id: string, rule: Rule, typing = false) {
  const draft = entry(id);
  if (!(typing && draft.typing)) draft.past.push(draft.current);
  draft.future = [];
  draft.current = rule;
  draft.typing = typing;
  changed();
}

/** Drops a rule's draft and its history (after Save, or Restore). */
export function clearRuleDraft(id: string) {
  if (drafts.delete(id)) changed();
}

/** Steps a rule's draft back or forward; false when there was nothing to step. */
export function stepRuleDraft(id: string, which: 'undo' | 'redo') {
  const draft = drafts.get(id);
  const from = which === 'undo' ? draft?.past : draft?.future;
  if (!draft || !from?.length) return false;
  const to = which === 'undo' ? draft.future : draft.past;
  to.push(draft.current);
  draft.current = from.pop();
  draft.typing = false;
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
  useSyncExternalStore(subscribe, () => version);
}
