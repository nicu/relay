// What starts a turn: a question, a recipe, or an answer asked again. Each
// writes the request and returns where it runs.

import type { TurnOrigin } from '../../shared/assistant';
import { sameOrigin, titleFrom } from '../../shared/assistant-turns';
import type { CommandParams } from '../../shared/commands';
import type { Conversation } from '../../shared/conversations';
import type { Recipe } from '../../shared/recipes';
import type { Preferences } from '../../shared/settings';
import type { ConversationsRepository } from '../db/conversations';
import { codeDefaults, type ChatLog } from './chat-log';
import { findRecipe, type TurnQueries } from './turn-request';
import type { TurnRunner } from './turn-runner';
import { isActive, type TurnStore } from './turn-store';
import { isEqual } from '../../shared/equal';

export function createConversationAsks(deps: {
  repo: ConversationsRepository;
  queries: TurnQueries;
  chats: ChatLog;
  turns: TurnStore;
  runner: TurnRunner;
  prefs: () => Preferences;
}) {
  const { repo, queries, chats, turns, runner } = deps;

  const needRecipe = (id: string) => {
    const recipe = findRecipe(queries, id);
    if (!recipe) throw new Error('That recipe no longer exists.');
    return recipe;
  };

  /** Asks a recipe in a conversation; the same recipe already queued or running for the same origin is reused. */
  const askRecipe = (
    conversation: Conversation,
    recipe: Recipe,
    origin: TurnOrigin,
  ) => {
    const active = Object.values(turns.all()).find(
      (turn) =>
        turn.conversationId === conversation.id &&
        turn.recipeId === recipe.id &&
        // A rule's ask isn't folded into the user's turn: it needs its own review.
        sameOrigin(turn.origin, origin) &&
        isActive(turn),
    );
    if (active) return active.id;
    const request = chats.post(conversation.id, {
      role: 'user',
      text: recipe.name,
      recipeId: recipe.id,
    });
    return runner.enqueue({ conversation, request, recipe, origin });
  };

  const askText = (conversation: Conversation, text: string) => {
    const request = chats.post(conversation.id, { role: 'user', text });
    return runner.enqueue({
      conversation,
      request,
      recipe: null,
      origin: { kind: 'app' },
    });
  };

  const start = (params: CommandParams<'assistant.startConversation'>) => {
    const recipe = params.recipeId ? needRecipe(params.recipeId) : null;
    const text = params.text?.trim();
    const conversation = chats.create({
      issueKey: params.issueKey,
      scope: params.scope,
      title:
        params.title ?? recipe?.name ?? (text ? titleFrom(text) : undefined),
      repos: params.repos,
      context:
        !params.issueKey && recipe?.reads.includes('code')
          ? ['code']
          : undefined,
      origin: params.origin,
    });
    const origin = params.origin ?? { kind: 'app' };
    const turnId = recipe
      ? askRecipe(conversation, recipe, origin)
      : text
        ? askText(conversation, text)
        : undefined;
    if (!turnId) chats.chatsChanged();
    return { conversationId: conversation.id, ...(turnId ? { turnId } : {}) };
  };

  const send = ({ conversationId, text }: CommandParams<'assistant.send'>) => {
    const conversation = repo.get(conversationId);
    if (!conversation) throw new Error('That conversation was deleted.');
    const words = text.trim();
    if (!words) throw new Error('Ask something first.');
    return { turnId: askText(conversation, words) };
  };

  /** The chat a recipe runs in: named, the issue's latest, or a new one. */
  const recipeChat = (
    params: CommandParams<'assistant.runRecipe'>,
    recipe: Recipe,
    origin: TurnOrigin,
  ): Conversation => {
    const conversation = params.conversationId
      ? repo.get(params.conversationId)
      : params.issueKey
        ? repo.latestForIssue(params.issueKey)
        : null;
    if (params.conversationId && !conversation) {
      throw new Error('That conversation was deleted.');
    }
    if (!conversation) {
      return chats.create({
        issueKey: params.issueKey,
        scope: params.scope,
        title: params.issueKey ? undefined : recipe.name,
        repos: params.repos,
        // A general chat reads code only as Use code says, with a
        // repository linked.
        context:
          !params.issueKey &&
          recipe.reads.includes('code') &&
          codeDefaults(deps.prefs()).every(Boolean)
            ? ['code']
            : undefined,
        origin,
      });
    }
    if (
      params.repos === undefined ||
      isEqual(params.repos, conversation.repos)
    ) {
      return conversation;
    }
    const picked = { ...conversation, repos: params.repos };
    repo.save(picked);
    return picked;
  };

  const runRecipe = (params: CommandParams<'assistant.runRecipe'>) => {
    const recipe = needRecipe(params.recipeId);
    const origin = params.origin ?? { kind: 'app' };
    const conversation = recipeChat(params, recipe, origin);
    const turnId = askRecipe(conversation, recipe, origin);
    return { conversationId: conversation.id, turnId };
  };

  const regenerate = ({ messageId }: CommandParams<'assistant.regenerate'>) => {
    const answered = repo.message(messageId);
    if (!answered || answered.role !== 'assistant') {
      throw new Error('That answer was deleted.');
    }
    const conversation = repo.get(answered.conversationId);
    if (!conversation) throw new Error('That conversation was deleted.');
    const messages = repo.messages(conversation.id);
    const at = messages.findIndex((m) => m.id === messageId);
    const request = messages
      .slice(0, at)
      .reverse()
      .find((m) => m.role === 'user');
    if (!request) throw new Error('There’s no question to ask again.');
    const recipe = findRecipe(queries, request.recipeId);
    if (request.recipeId && !recipe) {
      throw new Error('That recipe no longer exists.');
    }
    const turnId = runner.enqueue({
      conversation,
      request,
      recipe,
      origin: { kind: 'app' },
      regenerate: true,
      // A field's text asked without a recipe drafts for that field again.
      target: recipe ? undefined : answered.draft?.target,
    });
    return { turnId };
  };

  return { askRecipe, start, send, runRecipe, regenerate };
}
