// Conversation reads (queries `conversations`, `conversation`,
// `issueConversation`) from the `conversations` and `conversation_messages`
// tables (0022_conversations.sql). Local only, so `syncedAt` is null.
// See docs/assistant.md › Conversations.

import type {
  ConversationDetail,
  ConversationFilter,
  ConversationSummary,
} from '../../shared/conversations';
import {
  createConversationsRepository,
  type ConversationsRepository,
} from '../db/conversations';
import type { Database } from '../db/database';
import type { Queries } from './queries';

export type ConversationQueries = Pick<
  Queries,
  'conversations' | 'conversation' | 'issueConversation'
>;

/** How much of the newest message the list shows. */
const LAST_MAX = 160;

const shorten = (text: string) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > LAST_MAX ? `${flat.slice(0, LAST_MAX)}…` : flat;
};

/** The list the Assistant page shows: filtered, most recently updated first. */
export function listConversations(
  repo: ConversationsRepository,
  filter: ConversationFilter = {},
): ConversationSummary[] {
  let list = repo.all();
  if (filter.kind === 'issue') list = list.filter((c) => c.issueKey);
  if (filter.kind === 'general') list = list.filter((c) => !c.issueKey);
  if (filter.kind === 'scheduled') {
    list = list.filter((c) => c.origin.kind !== 'app');
  }
  if (filter.issueKey) {
    list = list.filter((c) => c.issueKey === filter.issueKey);
  }
  const summaries = repo.issueSummaries(
    list.flatMap((c) => (c.issueKey ? [c.issueKey] : [])),
  );
  const text = filter.text?.trim().toLowerCase();
  if (text) {
    const inMessages = repo.matchingMessages(text);
    list = list.filter(
      (c) =>
        inMessages.has(c.id) ||
        c.title.toLowerCase().includes(text) ||
        c.issueKey?.toLowerCase().includes(text) ||
        (c.issueKey && summaries.get(c.issueKey)?.toLowerCase().includes(text)),
    );
  }
  const last = repo.lastMessages();
  const drafts = repo.withWaitingDrafts();
  return list.map((conversation) => {
    const newest = last.get(conversation.id);
    const issueSummary = conversation.issueKey
      ? summaries.get(conversation.issueKey)
      : undefined;
    return {
      conversation,
      ...(issueSummary !== undefined ? { issueSummary } : {}),
      ...(newest ? { last: { ...newest, text: shorten(newest.text) } } : {}),
      hasDraft: drafts.has(conversation.id),
    };
  });
}

/** One conversation with its messages; null when it's gone. */
export function conversationDetail(
  repo: ConversationsRepository,
  id: string,
): ConversationDetail | null {
  const conversation = repo.get(id);
  return conversation
    ? { conversation, messages: repo.messages(conversation.id) }
    : null;
}

export function createConversationQueries(deps: {
  db: Database;
  /** For the list's issue summaries and search (read from the issues table instead). */
  queries: () => Pick<Queries, 'issueDetails'>;
}): ConversationQueries {
  const repo = createConversationsRepository(deps.db);
  return {
    conversations: ({ filter }) => ({
      data: listConversations(repo, filter),
      syncedAt: null,
    }),
    conversation: ({ id }) => ({
      data: conversationDetail(repo, id),
      syncedAt: null,
    }),
    issueConversation: ({ key }) => {
      const latest = repo.latestForIssue(key);
      return {
        data: latest ? conversationDetail(repo, latest.id) : null,
        syncedAt: null,
      };
    },
  };
}
