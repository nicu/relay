import { createElement } from 'react';
import type { Conversation } from '../../shared/conversations';
import {
  quickActionLabel,
  quickActionsFor,
  type QuickActionPlace,
  type Recipe,
} from '../../shared/recipes';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { useRecipes } from '../data/useRecipes';
import { Icon } from '../primitives';
import { recipeIcon } from '../view/assistantShape';
import type { MenuEntry } from './useContextMenu';
import { runCommand } from './useCommands';
import { useStore } from './useStore';

/**
 * A recipe as a menu row, the one look for recipes in every menu (`/`,
 * `All…`, an issue's Ask the Assistant ▸): its icon as the lead, at the
 * size of the issue menu's other icons, then its name (`label`).
 */
export function recipeMenuEntry(
  recipe: Recipe,
  run: () => void,
  label = recipe.name,
): MenuEntry {
  return {
    label,
    lead: createElement(Icon, { name: recipeIcon(recipe.icon), size: 'sm' }),
    run,
  };
}

/** How many recipes a chat's strip offers before `All…`. */
const STRIP_MAX = 3;

/**
 * A chat's recipes (reference/assistant-current §6): the first few of its
 * place for the Recipes strip (the quick actions ticked in Settings; an
 * Inbox item's own), every one of its scope for `All…` and `/` (the strip's
 * first, then the rest), and running one in the chat shown. An issue's
 * chat is made by its first run (`onStarted` has its id); a general chat
 * shown beside an issue runs an issue recipe in the issue's own chat; with
 * no chat yet, `start` starts one (the Assistant page's new chat, with its
 * scope).
 */
export function useChatRecipes({
  place,
  issueKey,
  conversation,
  onStarted,
  start,
}: {
  place: QuickActionPlace;
  /** The issue the chat is beside (the side panel's scope). */
  issueKey?: string;
  conversation?: Conversation;
  onStarted?: (conversationId: string) => void;
  /** Starts a chat with the recipe while there is none. */
  start?: (recipeId: string) => void;
}) {
  const prefs = useStore('app.preferences') ?? DEFAULT_PREFERENCES;
  const hasRepos = prefs.repositories.length > 0;
  const recipes = useRecipes().data ?? [];
  const quick = quickActionsFor(place, prefs.quickActions, recipes, hasRepos);
  const scope = place === 'general' ? 'general' : 'issue';
  const rest = recipes.filter(
    (recipe) =>
      recipe.scope === scope &&
      (hasRepos || !recipe.needsCode) &&
      !quick.includes(recipe),
  );

  const run = (recipeId: string) => {
    const recipe = recipes.find((r) => r.id === recipeId);
    const generalChat = !!conversation && !conversation.issueKey;
    if (generalChat && recipe?.scope === 'issue' && issueKey) {
      void runCommand('issue.runRecipe', { key: issueKey, recipeId });
      return;
    }
    if (conversation) {
      void runCommand('assistant.runRecipe', {
        recipeId,
        conversationId: conversation.id,
      });
      return;
    }
    if (start) {
      start(recipeId);
      return;
    }
    if (!issueKey) return;
    void runCommand('assistant.startConversation', { issueKey, recipeId }).then(
      (made) => made && onStarted?.(made.conversationId),
    );
  };

  const entry = (recipe: Recipe) =>
    recipeMenuEntry(
      recipe,
      () => run(recipe.id),
      quickActionLabel(place, recipe),
    );
  const menu: MenuEntry[] = [
    { header: 'Recipes' },
    ...quick.map(entry),
    ...(quick.length > 0 && rest.length > 0
      ? [{ separator: true } as const]
      : []),
    ...rest.map(entry),
    { separator: true },
    {
      label: 'Edit recipes…',
      run: () => void runCommand('nav.recipes', undefined),
    },
  ];

  return {
    /** The strip's chips. */
    strip: quick.slice(0, STRIP_MAX).map((recipe) => ({
      id: recipe.id,
      name: quickActionLabel(place, recipe),
    })),
    /** `All…` and `/`: every recipe of the scope. */
    menu,
    run,
  };
}
