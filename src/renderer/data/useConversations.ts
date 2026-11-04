import { useCallback } from 'react';
import {
  historyTree,
  type ConversationDetail,
  type ConversationFilter,
  type ConversationSummary,
  type HistoryNode,
} from '../../shared/conversations';
import type { TurnTiming } from '../../shared/assistant';
import type { TreeNode } from '../../shared/tree';
import {
  turnTimingStats,
  type TurnTimingStats,
} from '../../shared/turn-timings';
import { readOnce } from './client';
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

/** The issue's conversation for its Assistant tab; null: none yet. */
export function useIssueConversation(
  key: string,
): ReadResult<ConversationDetail | null> {
  return useDataQuery('issueConversation', { key });
}

/** The issue's newest conversation, read once (a command); null: none yet. */
export const readIssueConversation = (key: string) =>
  readOnce('issueConversation', { key });

/**
 * How the model has answered lately (Settings › Model): the newest answers'
 * timings as its stats, null under `MIN_ANSWERS`.
 */
export function useTurnTimingStats(
  model: string,
  limit = 200,
): ReadResult<TurnTimingStats | null> {
  const stats = useCallback(
    (timings: TurnTiming[]) => turnTimingStats(timings, model),
    [model],
  );
  return useDataQuery('turnTimings', { limit }, stats);
}
