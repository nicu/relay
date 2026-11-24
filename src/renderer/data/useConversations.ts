import {
  historyTree,
  type ConversationDetail,
  type ConversationFilter,
  type ConversationSummary,
  type HistoryNode,
} from '../../shared/conversations';
import type { TreeNode } from '../../shared/tree';
import { useDataQuery, type ReadResult } from './useDataQuery';

/** Conversations for the Assistant page, most recently updated first. */
export function useConversations(
  filter?: ConversationFilter,
): ReadResult<ConversationSummary[]> {
  return useDataQuery('conversations', { filter });
}

/** The Assistant page's history: the conversations as a tree of groups. */
export function useConversationHistory(
  filter?: ConversationFilter,
): ReadResult<TreeNode<HistoryNode>[]> {
  return useDataQuery('conversations', { filter }, historyTree);
}

/** One conversation with its messages; null when it's gone. */
export function useConversation(
  id: string,
): ReadResult<ConversationDetail | null> {
  return useDataQuery('conversation', { id });
}
