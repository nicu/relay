// Conversations and their messages, as the Assistant writes them: making a
// chat, adding to it (a user message adds what it tags), and telling every
// window.

import { randomUUID } from 'node:crypto';
import type { TurnOrigin } from '../../shared/assistant';
import { scopeTitle } from '../../shared/assistant-turns';
import type { CommandParams } from '../../shared/commands';
import {
  addTags,
  defaultIssueContext,
  tagsIn,
  type ContextPart,
  type Conversation,
  type ConversationMessage,
  type ConversationScope,
} from '../../shared/conversations';
import { topics, type Topic } from '../../shared/data/topics';
import type { Preferences } from '../../shared/settings';
import type { ConversationsRepository } from '../db/conversations';

export type ChatLog = ReturnType<typeof createChatLog>;

type NewMessage = Omit<
  ConversationMessage,
  'id' | 'conversationId' | 'createdAt'
>;

/** Preference `useCode`, and whether any repository is linked. */
export const codeDefaults = (prefs: Preferences): [boolean, boolean] => [
  prefs.useCode,
  prefs.repositories.length > 0,
];

export function createChatLog(deps: {
  repo: ConversationsRepository;
  changed: (topics: Topic[]) => void;
  prefs: () => Preferences;
}) {
  const { repo } = deps;

  const chatsChanged = () => deps.changed([topics.conversations()]);

  const create = (input: {
    scope?: ConversationScope;
    /** Tagged from the start (a recipe run on an issue, a rule's issues). */
    tags?: string[];
    /** The issue its turns are for, named up front. */
    target?: string;
    title?: string;
    repos?: Conversation['repos'];
    context?: ContextPart[];
    origin?: TurnOrigin;
  }): Conversation => {
    const now = Date.now();
    const tags = addTags(input.tags ?? [], input.target ? [input.target] : []);
    const conversation: Conversation = {
      id: randomUUID(),
      ...(input.scope ? { scope: input.scope } : {}),
      tags,
      ...(input.target ? { target: input.target } : {}),
      title: input.title?.trim() || scopeTitle(input.scope),
      repos: input.repos ?? 'auto',
      context:
        input.context ?? defaultIssueContext(...codeDefaults(deps.prefs())),
      origin: input.origin ?? { kind: 'app' },
      createdAt: now,
      updatedAt: now,
    };
    repo.save(conversation);
    return conversation;
  };

  const addMessage = (
    conversationId: string,
    fields: NewMessage,
  ): ConversationMessage => {
    const message: ConversationMessage = {
      id: randomUUID(),
      conversationId,
      createdAt: Date.now(),
      ...fields,
    };
    repo.addMessage(message);
    return message;
  };

  /**
   * Adds a message, bumps the chat in the list (a user message adds what it
   * tags to the chat's tags) and tells every window.
   */
  const post = (conversationId: string, fields: NewMessage) => {
    const message = addMessage(conversationId, fields);
    const conversation = repo.get(conversationId);
    if (conversation) {
      repo.save({
        ...conversation,
        ...(fields.role === 'user'
          ? { tags: addTags(conversation.tags, tagsIn(fields.text)) }
          : {}),
        updatedAt: Date.now(),
      });
    }
    chatsChanged();
    return message;
  };

  /** Makes `key` the chat's target (tagged too); the chat as saved. */
  const aim = (conversation: Conversation, key: string): Conversation => {
    const next = {
      ...conversation,
      tags: addTags(conversation.tags, [key]),
      target: key,
    };
    repo.save(next);
    return next;
  };

  /**
   * A handoff's note goes in the chat it left from, else a chat made for it
   * with its tags, so the record stays with the subject.
   */
  const logHandoff = ({
    conversationId,
    title,
    handoff,
  }: CommandParams<'agents.logHandoff'>) => {
    const { tags, scope } = handoff.params;
    const conversation =
      (conversationId ? repo.get(conversationId) : null) ??
      create({ tags, scope, title });
    post(conversation.id, {
      role: 'system',
      text: handoff.ask ?? '',
      handoff,
    });
    return conversation.id;
  };

  return { create, addMessage, post, aim, logHandoff, chatsChanged };
}
