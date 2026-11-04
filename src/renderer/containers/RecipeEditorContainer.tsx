import { useRecipes } from '../data/useRecipes';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useRecipesCursor } from '../hooks/useRecipesCursor';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';
import { RecipeEditorPanelContainer } from './RecipeEditorPanelContainer';

/**
 * The Recipes page's right panel: the open recipe's editor (name, icon,
 * scope, instructions, reads, result).
 */
export function RecipeEditorContainer() {
  const cursor = useRecipesCursor();
  const recipes = useRecipes();
  const recipe = recipes.data?.find((r) => r.id === cursor.current);
  const phase = useLoaderVisible(recipes.status === 'loading');
  if (phase !== 'content') {
    return phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null;
  }
  if (!recipe) {
    return (
      <MessagePresenter
        title="No recipe open"
        detail="Pick a recipe in the list, or start a new one."
      />
    );
  }
  return (
    <SidePanelSwitchContainer
      firstLabel="Recipe"
      reset={recipe.id}
      details={(sideSwitch) => (
        <RecipeEditorPanelContainer
          key={recipe.id}
          recipe={recipe}
          focusEditor={cursor.focusEditor}
          sideSwitch={sideSwitch}
        />
      )}
    />
  );
}
