import { useCommandHandler } from './useCommands';
import type { useNavigation } from './useNavigation';
import { selectRecipe } from './useRecipesCursor';

/**
 * The window's recipe handlers, like `useRuleCommands`: `recipes.edit` opens
 * Assistant › Recipes on a recipe from anywhere (an undo, a rule's picker).
 * Called once by the window frame.
 */
export function useRecipeCommands({
  navigation,
  showInspector,
}: {
  navigation: ReturnType<typeof useNavigation>;
  showInspector: () => void;
}) {
  useCommandHandler('recipes.edit', ({ id }) => {
    navigation.go('recipes');
    selectRecipe(id);
    showInspector();
  });
}
