import { createElement } from 'react';
import { agentLabel, type AgentSubject } from '../../shared/agents';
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
import { recipeIcon } from '../view-models/conversationEntries';
import type { MenuEntry } from './useContextMenu';
import { runCommand } from './useCommands';
import { useOpenInAgent } from './useOpenInAgent';
import { useStore } from './useStore';

/**
 * A recipe as a menu row, the one look for recipes in every menu (`/`,
 * ⌘K's recipes, an issue's Ask the Assistant ▸): its icon as the lead, at the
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

/**
 * A chat's recipes (reference/assistant-current §6): every one of its
 * scope for `/` (its place's quick actions first, as ticked in Settings or
 * an Inbox item's own, then the rest), and running one in the chat shown. An issue's
 * chat is made by its first run (`onStarted` has its id); a general chat
 * shown beside an issue runs an issue recipe in the issue's own chat; with
 * no chat yet, `start` starts one (the Assistant page's new chat, with its
 * scope). With an outside app picked on Ask's ⌄ (`composerSendTo`), a recipe
 * opens there instead, about the same subject.
 */
export function useChatRecipes({
  place,
  issueKey,
  conversation,
  onStarted,
  start,
  subject,
}: {
  place: QuickActionPlace;
  /** The issue the chat is beside (the side panel's scope). */
  issueKey?: string;
  conversation?: Conversation;
  onStarted?: (conversationId: string) => void;
  /** Starts a chat with the recipe while there is none. */
  start?: (recipeId: string) => void;
  /** What a chat not started yet is about, for an outside app. */
  subject?: () => AgentSubject;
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

  const sendTo = prefs.composerSendTo;
  const openInAgent = useOpenInAgent();
  /** An issue recipe in a chat beside an issue is about that issue. */
  const outsideSubject = (recipe: Recipe | undefined): AgentSubject => {
    const key =
      conversation?.issueKey ??
      (!conversation?.scope || recipe?.scope === 'issue'
        ? issueKey
        : undefined);
    if (key) return { issueKey: key };
    if (conversation?.scope) return { scope: conversation.scope };
    return subject?.() ?? {};
  };

  const run = (recipeId: string) => {
    const recipe = recipes.find((r) => r.id === recipeId);
    if (sendTo !== 'assistant') {
      void openInAgent(
        {
          target: sendTo,
          recipeId,
          conversationId: conversation?.id,
          ...outsideSubject(recipe),
        },
        conversation ? undefined : onStarted,
      );
      return;
    }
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
    {
      header:
        sendTo === 'assistant' ? 'Recipes' : `Recipes in ${agentLabel(sendTo)}`,
    },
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
    /** `/`: every recipe of the scope. */
    menu,
    run,
  };
}
