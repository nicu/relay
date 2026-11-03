import { recipeContent, type Recipe } from '../../shared/recipes';
import { createDraftStore } from './draftStore';

// Unsaved edits to recipes, per recipe id, kept in this window until Save or
// Restore (`draftStore`), as the Rules page keeps rules'.

const drafts = createDraftStore<Recipe>();

/** An edit to a recipe's draft: one undo step, or with `typing` one per run of keystrokes. */
export const editRecipeDraft = drafts.edit;

/** Drops a recipe's draft and its history (after Save, or Restore). */
export const clearRecipeDraft = drafts.clear;

/** Steps a recipe's draft back or forward; false when there was nothing to step. */
export const stepRecipeDraft = drafts.step;

/** A draft as it stands, saved or not. */
export const recipeDraftOf = drafts.current;

/** A recipe's unsaved draft, if it differs from the saved recipe. */
export function recipeDraft(saved: Recipe): Recipe | undefined {
  const draft = drafts.current(saved.id);
  if (!draft || recipeContent(draft) === recipeContent(saved)) return undefined;
  return draft;
}

/** Re-renders when any draft changes. */
export const useRecipeDrafts = drafts.use;
