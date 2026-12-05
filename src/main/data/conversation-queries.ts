// Conversation reads (queries `conversations`, `conversation`) from the `conversations` and `conversation_messages`
// tables (0022_conversations.sql). Local only, so `syncedAt` is null.
// See docs/assistant.md › Conversations.

import {
  conversationGroup,
  type Conversation,
  type ConversationDetail,
  type ConversationFilter,
  type ConversationSummary,
} from '../../shared/conversations';
import type { Page } from '../../shared/data/params';
import type { ConversationsRepository } from '../db/conversations';
import type { RulesRepository } from '../db/rules';
import type { Queries } from './queries';

export type ConversationQueries = Pick<
  Queries,
  'conversations' | 'conversation'
>;

/** How much of the newest message the list shows. */
const LAST_MAX = 160;

const shorten = (text: string) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > LAST_MAX ? `${flat.slice(0, LAST_MAX)}…` : flat;
};

/**
 * The chats as their menus list them: filtered, most recently updated
 * first, each with its history group (`conversationGroup`); the newest
 * `limit` and whether more follow, when given. Only the page's rows read
 * their newest message, handoff and drafts.
 */
export function listConversations(
  repo: ConversationsRepository,
  filter: ConversationFilter = {},
  ruleNames: ReadonlyMap<string, string> = new Map(),
  limit?: number,
): Page<ConversationSummary> {
  const text = filter.text?.trim().toLowerCase();
  // Without words to match, SQL stops at the page (one more: is there more?).
  let list = repo.filtered(
    filter,
    limit !== undefined && !text ? limit + 1 : undefined,
  );
  // A rule chat's rule, by name (gone: none).
  const ruleName = (c: Conversation) =>
    c.scope?.kind === 'rule' ? ruleNames.get(c.scope.id) : undefined;
  if (text) {
    const inMessages = repo.matchingMessages(
      text,
      list.map((c) => c.id),
    );
    // A tag is found by its key or its summary, as the app holds it.
    const issues = repo.issueSummaries(list.flatMap((c) => c.tags));
    list = list.filter(
      (c) =>
        inMessages.has(c.id) ||
        c.title.toLowerCase().includes(text) ||
        ruleName(c)?.toLowerCase().includes(text) ||
        c.tags.some(
          (key) =>
            key.toLowerCase().includes(text) ||
            issues.get(key)?.summary.toLowerCase().includes(text),
        ),
    );
  }
  const more = limit !== undefined && list.length > limit;
  if (more) list = list.slice(0, limit);
  const ids = list.map((c) => c.id);
  const last = repo.lastMessages(ids);
  const handoffs = repo.lastHandoffs(ids);
  const drafts = repo.withWaitingDrafts(ids);
  const items = list.map((conversation): ConversationSummary => {
    const newest = last.get(conversation.id);
    const handoff = handoffs.get(conversation.id);
    const rule = ruleName(conversation);
    return {
      conversation,
      group: conversationGroup(conversation),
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
  return { items, more };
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
  conversations: ConversationsRepository;
  /** Rule chats' rule names (the rules alone, not their runs). */
  rules: Pick<RulesRepository, 'list'>;
}): ConversationQueries {
  const { conversations: repo, rules } = deps;
  return {
    conversations: ({ filter, limit }) => ({
      data: listConversations(
        repo,
        filter,
        new Map(rules.list().map((rule) => [rule.id, rule.name])),
        limit,
      ),
      syncedAt: null,
    }),
    conversation: ({ id }) => ({
      data: conversationDetail(repo, id),
      syncedAt: null,
    }),
  };
}
