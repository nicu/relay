import { useRef } from 'react';
import type { Recipe } from '../../shared/recipes';
import { useMutation } from '../data/useMutation';
import { useRichTextFields } from '../data/useRichFields';
import { useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useFocusRequest } from './useFocusRequest';
import { useLocalUndo } from './useLocalUndo';
import {
  clearRecipeDraft,
  editRecipeDraft,
  recipeDraft,
  recipeDraftOf,
  stepRecipeDraft,
  useRecipeDrafts,
} from './useRecipeDrafts';
import { useSavedFlash } from './useSavedFlash';
import { recipeTargetEntries } from '../view-models/recipesPage';

/**
 * The open recipe's draft, like `useRuleEditor`: edits stay unsaved until
 * Save (⌘S `recipes.save`); Restore drops them. ⌘Z / ⇧⌘Z step through the
 * edits first (`useLocalUndo`); once saved, Save is a step on the app's stack.
 */
export function useRecipeEditor(recipe: Recipe, focusEditor: number) {
  const save = useMutation('recipeSave');
  const fields = useRichTextFields();
  const targetMenu = useMenuButton();
  const { saved, flash } = useSavedFlash();

  useRecipeDrafts();
  const id = recipe.id;
  const unsaved = recipeDraft(recipe);
  const draft = unsaved ?? recipe;
  const draftRef = useRef(draft);
  draftRef.current = draft;

  /** An edit: one undo step, or with `typing` one per run of keystrokes. */
  const update = (change: Partial<Recipe>, typing = false) =>
    editRecipeDraft(id, { ...draftRef.current, ...change }, typing);

  useLocalUndo((which) => stepRecipeDraft(id, which));
  const saveDraft = () => {
    if (!unsaved) return;
    void save.run({ recipe: unsaved }).then(() => {
      // An edit made while saving stays a draft.
      if (recipeDraftOf(id) === unsaved) clearRecipeDraft(id);
      flash();
    });
  };
  const restore = () => clearRecipeDraft(id);
  useCommandHandler('recipes.save', saveDraft);
  useCommandHandler('recipes.restore', restore);

  // ↵ in the list or a new recipe: the name takes focus, once per request.
  const nameRef = useFocusRequest('recipe', focusEditor);

  return {
    draft,
    unsaved: !!unsaved,
    saved,
    update,
    saveDraft,
    restore,
    nameRef,
    targetOpen: targetMenu.open,
    targetButtonRef: targetMenu.buttonRef,
    // Result: where the answer goes.
    openTarget: () =>
      void targetMenu.show(
        recipeTargetEntries(draftRef.current, fields.data ?? [], (target) =>
          update({ target }),
        ),
      ),
  };
}
