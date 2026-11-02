import type { Recipe } from '../../shared/recipes';
import { runCommand } from '../hooks/useCommands';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { selectRecipe } from '../hooks/useRecipesCursor';
import type { RecipesPage } from '../hooks/useRecipesPage';
import { useTokenPx } from '../hooks/useTokenPx';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { RecipeRowPresenter } from '../presenters/RecipeRowPresenter';
import { Loader } from '../primitives';
import { recipeRowView } from '../view-models/recipesPage';
import { VirtualListContainer } from './VirtualListContainer';

/** The Recipes page's list, or what stands in for it while it can't show. */
export function RecipesListContainer({ page }: { page: RecipesPage }) {
  const { recipes, all, shown, openId } = page;
  const rowHeight = useTokenPx('--rule-row-min-h');
  const phase = useLoaderVisible(recipes.status === 'loading');
  if (phase !== 'content') {
    return phase === 'loader' && <Loader size="page" label="Loading recipes" />;
  }
  if (recipes.status === 'error' && !recipes.data) {
    return (
      <MessagePresenter
        title="Couldn’t load recipes"
        detail={recipes.error}
        tone="error"
      />
    );
  }
  return (
    <VirtualListContainer<Recipe>
      handleRef={page.listRef}
      items={shown}
      getKey={(recipe) => recipe.id}
      estimateSize={() => rowHeight}
      measure
      multiple={false}
      label="Recipes"
      getLabel={(recipe) => recipe.name}
      selection={openId ? new Set([openId]) : new Set<string>()}
      onSelectionChange={(next) => {
        const id = [...next][0];
        if (id) selectRecipe(id);
      }}
      onActivate={(ids) => ids[0] && selectRecipe(ids[0], true)}
      onItemContextMenu={(recipe, at) => page.rowMenu(recipe, at)}
      onKeyDown={(event, navigation) =>
        page.rowKey(event, navigation.focusedIndex)
      }
      empty={
        <MessagePresenter
          title={all.length === 0 ? 'No recipes yet' : 'No recipes here'}
          detail={
            all.length === 0
              ? 'Create a recipe with New recipe, import some, or put the defaults back.'
              : 'Pick another filter to see the rest.'
          }
          action={
            all.length === 0
              ? {
                  label: 'Restore defaults',
                  onClick: () =>
                    void runCommand('recipes.restoreDefaults', undefined),
                }
              : undefined
          }
        />
      }
      renderItem={(recipe, state) => (
        <RecipeRowPresenter
          {...recipeRowView(recipe)}
          selected={state.selected}
          focused={state.focused}
          {...page.rowProps(recipe.id)}
        />
      )}
    />
  );
}
