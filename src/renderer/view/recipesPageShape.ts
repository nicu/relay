// The Recipes page's rows and its form's choices: the filter switch, a
// recipe's row, an import's checklist, the Icon, Runs on and Reads options,
// and the Result menu.

import type { RichTextField } from '../../shared/rich-fields';
import {
  readsText,
  targetsField,
  type RecipesFilter,
} from '../../shared/recipe-edit';
import {
  DEFAULT_RECIPES,
  READ_LABELS,
  RECIPE_ICONS,
  RECIPE_READS,
  SCOPE_LABELS,
  targetLabel,
  type Recipe,
  type RecipeRead,
  type RecipeScope,
  type RecipeTarget,
  type RecipesImportPreview,
} from '../../shared/recipes';
import type { MenuEntry } from '../hooks/useContextMenu';
import type { IconName, SegmentedOption } from '../primitives';
import type { ImportChecklistRowView } from '../presenters/ImportChecklistPresenter';
import type { RecipeReadView } from '../presenters/RecipeFormPresenter';
import { listed, recipeIcon } from './assistantShape';

export const RECIPE_FILTERS: SegmentedOption<RecipesFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'issue', label: 'Issue' },
  { value: 'general', label: 'General' },
];

export const RECIPE_ICON_OPTIONS: SegmentedOption<IconName>[] =
  RECIPE_ICONS.map((name) => ({ value: name, icon: name, label: name }));

export const RECIPE_SCOPE_OPTIONS: SegmentedOption<RecipeScope>[] = (
  ['issue', 'general'] as const
).map((value) => ({ value, label: SCOPE_LABELS[value] }));

/** Start clean's confirmation: "Test instructions, Release notes and …". */
export const startCleanText = () =>
  `${listed(DEFAULT_RECIPES.map((r) => r.name))} leave the list, edited or not. Your own recipes stay. Restore defaults brings them back.`;

/** A recipe's row, as `RecipeRowPresenter` draws it. */
export const recipeRowView = (recipe: Recipe) => ({
  name: recipe.name,
  icon: recipeIcon(recipe.icon),
  reads: readsText(recipe.reads),
  target: `→ ${targetLabel(recipe.target)}`,
  scope: SCOPE_LABELS[recipe.scope],
  builtIn: !!recipe.builtIn,
});

export const recipeImportRows = (
  preview: RecipesImportPreview,
  chosen: ReadonlySet<string>,
): ImportChecklistRowView[] =>
  preview.entries.map((entry) => ({
    id: entry.recipe.id,
    name: entry.recipe.name,
    state: entry.state,
    checked: chosen.has(entry.recipe.id),
  }));

/** Every read as a checkbox, those the recipe has checked. */
export const recipeReadViews = (
  reads: readonly RecipeRead[],
): RecipeReadView<RecipeRead>[] =>
  RECIPE_READS.map((read) => ({
    value: read,
    label: READ_LABELS[read],
    checked: reads.includes(read),
  }));

/**
 * Result: where the answer goes. A general recipe only has its note; one on
 * an issue a comment, the description, a site's field, or a note.
 */
export function recipeTargetEntries(
  recipe: Pick<Recipe, 'scope' | 'target'>,
  fields: readonly RichTextField[],
  onPick: (target: RecipeTarget) => void,
): MenuEntry[] {
  const pick = (
    label: string,
    target: RecipeTarget,
    checked: boolean,
  ): MenuEntry => ({ label, checked, run: () => onPick(target) });
  const plain = (kind: 'comment' | 'description' | 'note', checked: boolean) =>
    pick(targetLabel({ kind }), { kind }, checked);
  const now = recipe.target;
  if (recipe.scope === 'general') return [plain('note', true)];
  return [
    plain('comment', now.kind === 'comment'),
    plain('description', now.kind === 'description'),
    {
      label: 'Field',
      enabled: fields.length > 0,
      submenu: () =>
        fields.map((field) =>
          pick(
            field.name,
            { kind: 'field', fieldId: field.id, fieldName: field.name },
            targetsField(now, field),
          ),
        ),
      run: () => {},
    },
    { separator: true },
    plain('note', now.kind === 'note'),
  ];
}
