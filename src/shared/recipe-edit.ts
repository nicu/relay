// What the Recipes page does to a recipe, without the page: its filter, the
// edits its form makes, and the sentences it says about one.

import type { RichTextField } from './rich-fields';
import {
  READ_LABELS,
  RECIPE_READS,
  fieldNamed,
  type Recipe,
  type RecipeRead,
  type RecipeScope,
  type RecipeTarget,
} from './recipes';

export type RecipesFilter = 'all' | 'issue' | 'general';

export const matchesRecipesFilter = (recipe: Recipe, filter: RecipesFilter) =>
  filter === 'all' || recipe.scope === filter;

/** A general recipe has no issue to post to: its result is a note. */
export const scopeEdit = (scope: RecipeScope): Partial<Recipe> =>
  scope === 'general'
    ? { scope, target: { kind: 'note' }, needsCode: undefined }
    : { scope };

/** The reads with `read` taken out or put in, in their fixed order. */
export const toggledRead = (
  reads: readonly RecipeRead[],
  read: RecipeRead,
): RecipeRead[] =>
  reads.includes(read)
    ? reads.filter((r) => r !== read)
    : RECIPE_READS.filter((r) => r === read || reads.includes(r));

/** Needs code: needing it reads it too. */
export const needsCodeEdit = (
  reads: readonly RecipeRead[],
  checked: boolean,
): Partial<Recipe> =>
  checked
    ? {
        needsCode: true,
        reads: reads.includes('code') ? [...reads] : [...reads, 'code'],
      }
    : { needsCode: undefined };

/** What the form says under Result. */
export function targetNote(recipe: Pick<Recipe, 'scope' | 'target'>) {
  if (recipe.scope === 'general') {
    return 'A general recipe answers in its conversation; it reads Relay’s data instead of one issue.';
  }
  return recipe.target.kind === 'note'
    ? undefined
    : 'A draft to review: nothing reaches Jira until you post or save it.';
}

/** Whether a site field is the one this target writes to. */
export const targetsField = (target: RecipeTarget, field: RichTextField) =>
  (target.kind === 'field' && target.fieldId === field.id) ||
  (target.kind === 'namedField' &&
    fieldNamed([field], target.fieldName) !== null);

/** What a row says it reads. */
export const readsText = (reads: readonly RecipeRead[]) =>
  reads.map((read) => READ_LABELS[read]).join(', ') || 'Its instructions only';

/** What deleting a recipe keeps, and how a default comes back. */
export const recipeDeleteText = (recipe: Pick<Recipe, 'name' | 'builtIn'>) =>
  recipe.builtIn
    ? `“${recipe.name}” leaves the list. Restore defaults brings it back.`
    : `“${recipe.name}” leaves the list. Its past conversations stay.`;
