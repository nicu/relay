import { createLocalStore, useLocalStore } from './localStore';

/**
 * Assistant › Recipes state shared by the list (main area), the editor
 * (right panel) and the window (`recipes.edit` opens a recipe from anywhere),
 * like `useRulesCursor`.
 */
export interface RecipesCursor {
  /** The recipe open in the editor. */
  current: string | null;
  /** Bumped to ask the editor to take focus (↵ in the list, a new recipe). */
  focusEditor: number;
}

const cursor = createLocalStore<RecipesCursor>({
  current: null,
  focusEditor: 0,
});

/** Which recipe is open. One per window. */
export function useRecipesCursor() {
  return useLocalStore(cursor);
}

/** Opens a recipe in the editor (from outside React too). */
export function selectRecipe(id: string | null, focusEditor = false) {
  const now = cursor.get();
  cursor.set({
    current: id,
    focusEditor: focusEditor ? now.focusEditor + 1 : now.focusEditor,
  });
}
