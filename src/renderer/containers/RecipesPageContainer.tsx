import { recipeDeleteText } from '../../shared/recipe-edit';
import { runCommand } from '../hooks/useCommands';
import { useListHints } from '../hooks/useListHints';
import { usePlatform } from '../hooks/usePlatform';
import { useRecipesPage } from '../hooks/useRecipesPage';
import { RulesPageLayout } from '../layouts/RulesPageLayout';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';
import { ImportChecklistPresenter } from '../presenters/ImportChecklistPresenter';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import { startCleanText } from '../../shared/recipes';
import { RECIPE_FILTERS, recipeImportRows } from '../view-models/recipesPage';
import { KeyHintsContainer } from './KeyHintsContainer';
import { RecipesListContainer } from './RecipesListContainer';

/**
 * Assistant › Recipes (page `recipes`): the ordered recipe list with its
 * filter, ⋯ import, export, Restore defaults and Start clean, drag to
 * reorder, and the recipe commands (⌘N, ⌘D, ⌘⌫), like the Rules page. The
 * editor is in the right panel (`RecipeEditorContainer`).
 */
export function RecipesPageContainer() {
  const { shortcutFor } = usePlatform();
  const { hint, hints } = useListHints();
  const page = useRecipesPage();
  const { importing, confirm } = page;
  return (
    <RulesPageLayout
      header={
        <ListPageHeaderPresenter
          title="Recipes"
          count={page.all.length}
          newLabel="New recipe"
          newShortcut={shortcutFor('recipes.new')}
          onNew={() => void runCommand('recipes.new', undefined)}
          menuLabel="Recipes"
          menuOpen={page.recipesMenu.open}
          menuButtonRef={page.recipesMenu.buttonRef}
          onOpenMenu={page.openRecipesMenu}
          filterLabel="Show recipes"
          filters={RECIPE_FILTERS}
          filter={page.filter}
          onFilterChange={page.setFilter}
        />
      }
      list={<RecipesListContainer page={page} />}
      footer={null}
      keys={
        <KeyHintsContainer
          hints={hints(
            [
              ...hint('recipes.duplicate', 'Duplicate'),
              ...hint('recipes.delete', 'Delete'),
            ],
            { issues: false },
          )}
        />
      }
      overlay={
        <>
          {importing.state && (
            <ImportChecklistPresenter
              title="Import recipes"
              fileName={importing.state.preview.fileName}
              noun={['recipe', 'recipes']}
              rows={recipeImportRows(
                importing.state.preview,
                importing.state.chosen,
              )}
              onToggle={importing.toggle}
              onApply={page.applyImport}
              onCancel={importing.close}
            />
          )}
          {confirm?.kind === 'delete' && (
            <ConfirmPresenter
              title="Delete recipe?"
              detail={recipeDeleteText(confirm.recipe)}
              confirmLabel="Delete"
              onConfirm={() => page.deleteNow(confirm.recipe)}
              onCancel={page.cancelConfirm}
            />
          )}
          {confirm?.kind === 'startClean' && (
            <ConfirmPresenter
              title="Remove the default recipes?"
              detail={startCleanText()}
              confirmLabel="Remove defaults"
              onConfirm={page.confirmStartClean}
              onCancel={page.cancelConfirm}
            />
          )}
        </>
      }
    />
  );
}
