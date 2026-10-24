import type {
  ConversationDetail,
  ConversationFilter,
  ConversationSummary,
} from '../../shared/conversations';
import { useDataQuery, type ReadResult } from './useDataQuery';

/** Conversations for the Assistant page, most recently updated first. */
export function useConversations(
  filter?: ConversationFilter,
): ReadResult<ConversationSummary[]> {
  return useDataQuery('conversations', { filter });
}

/** One conversation with its messages; null when it's gone. */
export function useConversation(
  id: string,
): ReadResult<ConversationDetail | null> {
  return useDataQuery('conversation', { id });
}

/** The issue's conversation for its Assistant tab; null: none yet. */
export function useIssueConversation(
  key: string,
): ReadResult<ConversationDetail | null> {
  return useDataQuery('issueConversation', { key });
}

/** The newest answers' timings, newest first (Settings › Model). */
export function useTurnTimings(limit = 200) {
  return useDataQuery('turnTimings', { limit });
}
