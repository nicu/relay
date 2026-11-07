import { skillContent, type Skill } from '../../shared/skills';
import { createDraftStore } from './draftStore';

// Unsaved edits to skills, per skill id, kept in this window until Save or
// Restore (`draftStore`), as the Rules page keeps rules'.

const drafts = createDraftStore<Skill>();

/** An edit to a skill's draft: one undo step, or with `typing` one per run of keystrokes. */
export const editSkillDraft = drafts.edit;

/** Drops a skill's draft and its history (after Save, or Restore). */
export const clearSkillDraft = drafts.clear;

/** Steps a skill's draft back or forward; false when there was nothing to step. */
export const stepSkillDraft = drafts.step;

/** A draft as it stands, saved or not. */
export const skillDraftOf = drafts.current;

/** A skill's unsaved draft, if it differs from the saved skill. */
export function skillDraft(saved: Skill): Skill | undefined {
  const draft = drafts.current(saved.id);
  if (!draft || skillContent(draft) === skillContent(saved)) return undefined;
  return draft;
}

/** Re-renders when any draft changes. */
export const useSkillDrafts = drafts.use;
