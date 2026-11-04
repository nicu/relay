// What starts a turn: a question, a recipe, or an answer asked again. Each
// writes the request and returns where it runs. A chat is about what it
// tags; a recipe run on an issue tags it and makes it the chat's target.

import type { TurnOrigin } from '../../shared/assistant';
import { sameOrigin, titleFrom } from '../../shared/assistant-turns';
import type { CommandParams } from '../../shared/commands';
import {
  chatSubject,
  tagsText,
  type Conversation,
  type ConversationMessage,
} from '../../shared/conversations';
import type { Recipe } from '../../shared/recipes';
import type { Preferences } from '../../shared/settings';
import type { ConversationsRepository } from '../db/conversations';
import type { ChatLog } from './chat-log';
import type { TargetQuestions } from './target-questions';
import { findRecipe, type TurnQueries } from './turn-request';
import type { TurnRunner } from './turn-runner';
import { isActive, type TurnStore } from './turn-store';
import { isEqual } from '../../shared/equal';

/** A recipe's request as the chat shows it: its name, and the issues it's on. */
export const recipeAsk = (recipe: Recipe, keys: readonly string[]) =>
  keys.length > 0 ? `${recipe.name} for ${tagsText(keys)}` : recipe.name;

export function createConversationAsks(deps: {
  repo: ConversationsRepository;
  queries: TurnQueries;
  chats: ChatLog;
  turns: TurnStore;
  runner: TurnRunner;
  targets: TargetQuestions;
  prefs: () => Preferences;
}) {
  const { repo, queries, chats, turns, runner, targets } = deps;

  const needRecipe = (id: string) => {
    const recipe = findRecipe(queries, id);
    if (!recipe) throw new Error('That recipe no longer exists.');
    return recipe;
  };

  /** The chat as stored now (a message just posted changed its tags). */
  const fresh = (conversation: Conversation) =>
    repo.get(conversation.id) ?? conversation;

  /**
   * Asks a recipe in a conversation, on `issueKey` when given (tagged, and
   * the chat's target); `about`: the issues the request names besides (a
   * rule's). The same recipe already queued or running for the same origin
   * is reused.
   */
  const askRecipe = (
    conversation: Conversation,
    recipe: Recipe,
    origin: TurnOrigin,
    issueKey?: string,
    about: readonly string[] = [],
  ) => {
    const active = Object.values(turns.all()).find(
      (turn) =>
        turn.conversationId === conversation.id &&
        turn.recipeId === recipe.id &&
        (!issueKey || turn.issueKey === issueKey) &&
        // A rule's ask isn't folded into the user's turn: it needs its own review.
        sameOrigin(turn.origin, origin) &&
        isActive(turn),
    );
    if (active) return active.id;
    if (origin.kind === 'app') targets.dropOpen(conversation.id);
    if (issueKey) chats.aim(conversation, issueKey);
    const request = chats.post(conversation.id, {
      role: 'user',
      text: recipeAsk(recipe, issueKey ? [issueKey] : about),
      recipeId: recipe.id,
    });
    return runner.enqueue({
      conversation: fresh(conversation),
      request,
      recipe,
      origin,
    });
  };

  /**
   * Words asked. One tag alone answers the chat's open "Which issue?" (its
   * turn runs); anything else is a turn of its own, and drops it.
   */
  const askText = (conversation: Conversation, text: string): string => {
    const request = chats.post(conversation.id, { role: 'user', text });
    const resumed = targets.answerWithMessage(conversation.id, request);
    if (resumed) return resumed;
    targets.dropOpen(conversation.id);
    return runner.enqueue({
      conversation: fresh(conversation),
      request,
      recipe: null,
      origin: { kind: 'app' },
    });
  };

  const start = (params: CommandParams<'assistant.startConversation'>) => {
    const recipe = params.recipeId ? needRecipe(params.recipeId) : null;
    const text = params.text?.trim();
    const conversation = chats.create({
      scope: params.scope,
      tags: params.tags,
      title:
        params.title ?? recipe?.name ?? (text ? titleFrom(text) : undefined),
      repos: params.repos,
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

  /** The chat a recipe runs in: named, or a new one with its scope's tags. */
  const recipeChat = (
    params: CommandParams<'assistant.runRecipe'>,
    recipe: Recipe,
    origin: TurnOrigin,
  ): Conversation => {
    if (!params.conversationId) {
      const { scope, tags } = chatSubject(params.scope);
      return chats.create({
        scope,
        tags,
        title: recipe.name,
        repos: params.repos,
        origin,
      });
    }
    const conversation = repo.get(params.conversationId);
    if (!conversation) throw new Error('That conversation was deleted.');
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
    const turnId = askRecipe(
      conversation,
      recipe,
      origin,
      params.issueKey,
      params.conversationId ? [] : conversation.tags,
    );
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
      .find((m): m is ConversationMessage => m.role === 'user');
    if (!request) throw new Error('There’s no question to ask again.');
    const recipe = findRecipe(queries, request.recipeId);
    if (request.recipeId && !recipe) {
      throw new Error('That recipe no longer exists.');
    }
    // A draft goes to the issue it went to before.
    const issueKey = answered.draft?.issueKey;
    const turnId = runner.enqueue({
      conversation: issueKey ? chats.aim(conversation, issueKey) : conversation,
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
