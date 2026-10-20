import { issueRecipes } from '../../shared/recipes';
import { readRecipes } from '../data/useRecipes';
import { recipeIcon } from '../view/assistantShape';
import { createElement } from 'react';
import { Icon } from '../primitives';
import { menuOrigin } from './menuHost';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import {
  requestConversationTab,
  selectConversation,
  useConversationCursor,
} from './useConversationCursor';

/**
 * Ask the Assistant about an issue: its recipes (each runs
 * `issue.runRecipe`), then its conversation and the Recipes page. The
 * issue menu's submenu and `issue.askAssistant`'s menu.
 */
export async function issueRecipeEntries(key: string): Promise<MenuEntry[]> {
  const recipes = issueRecipes(await readRecipes());
  return [
    ...recipes.map(
      (recipe): MenuEntry => ({
        label: recipe.name,
        lead: createElement(Icon, {
          name: recipeIcon(recipe.icon),
          size: 'sm',
        }),
        run: () =>
          void runCommand('issue.runRecipe', { key, recipeId: recipe.id }),
      }),
    ),
    ...(recipes.length > 0 ? [{ separator: true } as const] : []),
    {
      label: 'Open conversation',
      run: () => void runCommand('issue.openConversation', { key }),
    },
    {
      label: 'Edit recipes…',
      run: () => void runCommand('nav.recipes', undefined),
    },
  ];
}

/**
 * The window's Assistant commands that show something: an issue's
 * conversation (its Assistant tab, opening the issue when nothing shows
 * it), running a recipe there, the recipes menu, and the Assistant page's
 * conversation and New conversation dialog. Mount once per window, with
 * `showAssistant` going to the Assistant page; while it's shown
 * (`assistantShown`) the page handles New conversation itself, so ⌘N is
 * its own there and New issue elsewhere.
 */
export function useAssistantCommands(
  showAssistant: () => void,
  assistantShown: boolean,
) {
  const openMenu = useContextMenu();
  const [, setCursor] = useConversationCursor();

  useCommandHandler('issue.openConversation', ({ key }) => {
    if (!requestConversationTab(key)) void runCommand('issue.open', { key });
  });
  useCommandHandler('issue.runRecipe', ({ key, recipeId }) => {
    void runCommand('assistant.runRecipe', { recipeId, issueKey: key });
    void runCommand('issue.openConversation', { key });
  });
  useCommandHandler('issue.askAssistant', ({ key }) => {
    void issueRecipeEntries(key).then((entries) =>
      openMenu([{ header: 'Ask the Assistant' }, ...entries], menuOrigin(), {
        label: `Ask the Assistant about ${key}`,
      }),
    );
  });
  useCommandHandler('assistant.openConversation', ({ id }) => {
    selectConversation(id);
    showAssistant();
  });
  useCommandHandler(
    'assistant.newConversation',
    () => {
      setCursor({ composing: true });
      showAssistant();
    },
    !assistantShown,
    true,
  );
}
