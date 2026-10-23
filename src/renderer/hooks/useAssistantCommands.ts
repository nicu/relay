import {
  issueRecipes,
  quickActionsFor,
  type Recipe,
} from '../../shared/recipes';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { readRecipes } from '../data/useRecipes';
import { menuOrigin } from './menuHost';
import { recipeMenuEntry } from './useChatRecipes';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import {
  requestConversationTab,
  selectConversation,
  useConversationCursor,
} from './useConversationCursor';
import { showFieldInIssue } from './useFieldTabRequest';
import { readStore } from './useStore';

/**
 * Ask the Assistant about an issue: the quick actions (Settings ›
 * Assistant), the issue's other recipes in a submenu, each running
 * `issue.runRecipe`; then its chat and the Recipes page. The issue menu's
 * submenu and `issue.askAssistant`'s menu. Recipes that need code stay out
 * while no repository is linked.
 */
export async function issueRecipeEntries(key: string): Promise<MenuEntry[]> {
  const recipes = await readRecipes();
  const prefs = readStore('app.preferences') ?? DEFAULT_PREFERENCES;
  const hasRepos = prefs.repositories.length > 0;
  const quick = quickActionsFor('issue', prefs.quickActions, recipes, hasRepos);
  const others = issueRecipes(recipes).filter(
    (recipe) => !quick.includes(recipe) && (hasRepos || !recipe.needsCode),
  );
  const entryOf = (recipe: Recipe): MenuEntry =>
    recipeMenuEntry(
      recipe,
      () => void runCommand('issue.runRecipe', { key, recipeId: recipe.id }),
    );
  return [
    ...quick.map(entryOf),
    ...(others.length > 0
      ? [
          {
            label: quick.length > 0 ? 'More recipes' : 'Recipes',
            // "More" is no place: found recipes read `Ask the Assistant`.
            overflow: quick.length > 0,
            submenu: () => others.map(entryOf),
            run: () => {},
          },
        ]
      : []),
    ...(quick.length + others.length > 0 ? [{ separator: true } as const] : []),
    {
      label: 'Open chat',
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

  // The issue's chat is the side panel's Assistant: shown, beside the
  // issue (opened when no panel shows it).
  useCommandHandler('issue.openConversation', ({ key }) => {
    void runCommand('view.showInspector', undefined);
    if (!requestConversationTab(key)) void runCommand('issue.open', { key });
  });
  // Show in issue for a named field: the card showing the issue brings its
  // tab forward, else the issue opens with it (the chat card, the
  // Assistant page's context, the Activity entry). With none named, the
  // card showing the issue picks it.
  useCommandHandler(
    'issue.showSuggestion',
    ({ key, field }) => {
      if (field) showFieldInIssue(key, field);
    },
    true,
    true,
  );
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
