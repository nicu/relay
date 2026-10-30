// Conversation reads (queries `conversations`, `conversation`,
// `issueConversation`, `turnTimings`) from the `conversations` and `conversation_messages`
// tables (0022_conversations.sql). Local only, so `syncedAt` is null.
// See docs/assistant.md › Conversations.

import {
  conversationGroup,
  type Conversation,
  type ConversationDetail,
  type ConversationFilter,
  type ConversationSummary,
} from '../../shared/conversations';
import {
  createConversationsRepository,
  type ConversationsRepository,
} from '../db/conversations';
import type { Database } from '../db/database';
import type { Queries } from './queries';

export type ConversationQueries = Pick<
  Queries,
  'conversations' | 'conversation' | 'issueConversation' | 'turnTimings'
>;

/** How much of the newest message the list shows. */
const LAST_MAX = 160;

const shorten = (text: string) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > LAST_MAX ? `${flat.slice(0, LAST_MAX)}…` : flat;
};

/** The issue a conversation is about: its own, or a general chat's epic. */
const aboutKey = (c: Conversation) =>
  c.issueKey ?? (c.scope?.kind === 'epic' ? c.scope.key : undefined);

/**
 * The list the Assistant page shows: filtered, most recently updated
 * first, each with its history group (`conversationGroup`).
 */
export function listConversations(
  repo: ConversationsRepository,
  filter: ConversationFilter = {},
  ruleNames: ReadonlyMap<string, string> = new Map(),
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
  if (filter.ruleId) {
    list = list.filter(
      (c) => c.scope?.kind === 'rule' && c.scope.id === filter.ruleId,
    );
  }
  const issues = repo.issueSummaries(
    list.flatMap((c) => {
      const key = aboutKey(c);
      return key ? [key] : [];
    }),
  );
  // A rule chat's rule, by name (gone: none).
  const ruleName = (c: Conversation) =>
    c.scope?.kind === 'rule' ? ruleNames.get(c.scope.id) : undefined;
  const text = filter.text?.trim().toLowerCase();
  if (text) {
    const inMessages = repo.matchingMessages(text);
    list = list.filter((c) => {
      const key = aboutKey(c);
      return (
        inMessages.has(c.id) ||
        c.title.toLowerCase().includes(text) ||
        ruleName(c)?.toLowerCase().includes(text) ||
        key?.toLowerCase().includes(text) ||
        (key && issues.get(key)?.summary.toLowerCase().includes(text))
      );
    });
  }
  const last = repo.lastMessages();
  const handoffs = repo.lastHandoffs();
  const drafts = repo.withWaitingDrafts();
  return list.map((conversation) => {
    const newest = last.get(conversation.id);
    const handoff = handoffs.get(conversation.id);
    const key = aboutKey(conversation);
    const issue = key ? issues.get(key) : undefined;
    const rule = ruleName(conversation);
    return {
      conversation,
      group: conversationGroup(
        conversation,
        conversation.issueKey ? issue?.type : undefined,
      ),
      ...(issue ? { issueSummary: issue.summary, issueType: issue.type } : {}),
      ...(rule !== undefined ? { ruleName: rule } : {}),
      ...(newest ? { last: { ...newest, text: shorten(newest.text) } } : {}),
      ...(handoff && handoff.at >= (newest?.at ?? 0)
        ? {
            handoff: {
              target: handoff.handoff.target,
              ...(handoff.handoff.ask ? { ask: handoff.handoff.ask } : {}),
              at: handoff.at,
            },
          }
        : {}),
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
  /**
   * For the list's issue summaries and search (read from the issues table
   * instead), and rule chats' rule names.
   */
  queries: () => Pick<Queries, 'issueDetails' | 'rules'>;
}): ConversationQueries {
  const repo = createConversationsRepository(deps.db);
  return {
    conversations: ({ filter }) => ({
      data: listConversations(
        repo,
        filter,
        new Map(
          deps
            .queries()
            .rules({})
            .data.rules.map(({ rule }) => [rule.id, rule.name]),
        ),
      ),
      syncedAt: null,
    }),
    turnTimings: ({ limit }) => ({
      data: repo.turnTimings(Math.min(limit ?? 200, 1000)),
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
