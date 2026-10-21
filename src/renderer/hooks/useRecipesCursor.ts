import { createEditorCursor } from './editorCursor';

const recipes = createEditorCursor();

/** Which recipe is open on Assistant › Recipes. One per window. */
export const useRecipesCursor = recipes.use;

/** Opens a recipe in the editor (from outside React too). */
export const selectRecipe = recipes.select;
