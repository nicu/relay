import type {
  ConversationDetail,
  ConversationFilter,
  ConversationSummary,
} from '../../shared/conversations';
import { itemsOf } from './client';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * Chats, most recently updated first: those the filter names (the open
 * one by id, the runs', an issue's), or the newest `limit`. A menu of every
 * chat reads its pages itself (`useChatMenu`).
 */
export function useConversations(
  filter?: ConversationFilter,
  limit?: number,
): ReadResult<ConversationSummary[]> {
  return useDataQuery('conversations', { filter, limit }, itemsOf);
}

/** One conversation with its messages; null when it's gone. */
export function useConversation(
  id: string,
): ReadResult<ConversationDetail | null> {
  return useDataQuery('conversation', { id });
}
