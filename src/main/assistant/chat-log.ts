// Conversations and their messages, as the Assistant writes them: making a
// chat, adding to it, and telling every window.

import { randomUUID } from 'node:crypto';
import type { TurnOrigin } from '../../shared/assistant';
import { scopeTitle } from '../../shared/assistant-turns';
import type { CommandParams } from '../../shared/commands';
import {
  defaultIssueContext,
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
    issueKey?: string;
    scope?: ConversationScope;
    title?: string;
    repos?: Conversation['repos'];
    context?: ContextPart[];
    origin?: TurnOrigin;
  }): Conversation => {
    const now = Date.now();
    const conversation: Conversation = {
      id: randomUUID(),
      ...(input.issueKey ? { issueKey: input.issueKey } : {}),
      ...(!input.issueKey && input.scope ? { scope: input.scope } : {}),
      title:
        input.title?.trim() ||
        (input.issueKey ? input.issueKey : scopeTitle(input.scope)),
      repos: input.repos ?? 'auto',
      context:
        input.context ??
        (input.issueKey
          ? defaultIssueContext(...codeDefaults(deps.prefs()))
          : []),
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

  /** Adds a message, bumps the chat in the list and tells every window. */
  const post = (conversationId: string, fields: NewMessage) => {
    const message = addMessage(conversationId, fields);
    const conversation = repo.get(conversationId);
    if (conversation) repo.save({ ...conversation, updatedAt: Date.now() });
    chatsChanged();
    return message;
  };

  /**
   * A handoff's note goes in the chat it left from, else the issue's
   * latest, else a chat made for it, so the record stays with the subject.
   */
  const logHandoff = ({
    conversationId,
    title,
    handoff,
  }: CommandParams<'agents.logHandoff'>) => {
    const { issueKey, scope } = handoff.params;
    const conversation =
      (conversationId ? repo.get(conversationId) : null) ??
      (issueKey ? repo.latestForIssue(issueKey) : null) ??
      create({ issueKey, scope, title });
    post(conversation.id, {
      role: 'system',
      text: handoff.ask ?? '',
      handoff,
    });
    return conversation.id;
  };

  return { create, addMessage, post, logHandoff, chatsChanged };
}
