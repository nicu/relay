import { isEqual } from '../../shared/equal';
import type { Playbook } from '../../shared/playbooks';
import { createDraftStore } from './draftStore';

// Unsaved edits to playbooks, per playbook id, kept in this window until
// Save or Restore (`draftStore`), as the Skills page keeps skills'.

const drafts = createDraftStore<Playbook>();

/** An edit to a playbook's draft: one undo step, or with `typing` one per run of keystrokes. */
export const editPlaybookDraft = drafts.edit;

/** Drops a playbook's draft and its history (after Save, or Restore). */
export const clearPlaybookDraft = drafts.clear;

/** Steps a playbook's draft back or forward; false when there was nothing to step. */
export const stepPlaybookDraft = drafts.step;

/** A draft as it stands, saved or not. */
export const playbookDraftOf = drafts.current;

/** A playbook's unsaved draft, if it differs from the saved one. */
export function playbookDraft(saved: Playbook): Playbook | undefined {
  const draft = drafts.current(saved.id);
  if (!draft || isEqual(draft, saved)) return undefined;
  return draft;
}

/** Re-renders when any draft changes. */
export const usePlaybookDrafts = drafts.use;
