import { quickActionsFor } from '../../shared/recipes';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { useRecipes } from '../data/useRecipes';
import { caretAnchor } from '../primitives';
import type { StarterView } from '../presenters/ConversationStartPresenter';
import { starterDetail } from '../view/assistantPageShape';
import { useChatRecipes } from './useChatRecipes';
import { useCommandHandler } from './useCommands';
import { useContextMenu, useMenuButton } from './useContextMenu';
import { useStore } from './useStore';

/** Starter cards an empty chat offers. */
const STARTERS_MAX = 4;

/**
 * The shown chat's recipes, wherever it sits (the side panel, the
 * Assistant page): `useChatRecipes` (the strip, the menu, running one in
 * the chat), the empty chat's starter cards (the place's first quick
 * actions, each with its line), and `assistant.recipes`: at the box's
 * caret for `/` (`atComposer`), under the strip's All… while it shows,
 * else at the focused element (⌘K).
 */
export function useAssistantRecipes(
  options: Parameters<typeof useChatRecipes>[0],
) {
  const recipes = useChatRecipes(options);
  const prefs = useStore('app.preferences') ?? DEFAULT_PREFERENCES;
  const stored = useRecipes().data ?? [];
  const openMenu = useContextMenu();
  const all = useMenuButton();

  useCommandHandler('assistant.recipes', (params) => {
    const options = { label: 'Recipes' };
    if (params?.atComposer) {
      // A point (a press in the box closes it).
      void openMenu(recipes.menu, caretAnchor(), options);
    } else if (all.buttonRef.current) {
      void all.show(recipes.menu, options);
    } else {
      const at = document.activeElement;
      void openMenu(
        recipes.menu,
        at instanceof HTMLElement ? at : undefined,
        options,
      );
    }
  });

  const starters: StarterView[] = quickActionsFor(
    options.place,
    prefs.quickActions,
    stored,
    prefs.repositories.length > 0,
  )
    .slice(0, STARTERS_MAX)
    .map((recipe) => ({
      id: recipe.id,
      name: recipe.name,
      detail: starterDetail(recipe.id, recipe.prompt),
    }));

  return { ...recipes, starters, all };
}
