import { usePendingChangeSets } from '../data/useChangeSets';
import { usePendingMcpRequests } from '../data/useMcpRequests';
import { useRuleAsks } from '../data/useRuleAsks';
import { reviewItems } from '../view-models/review';

/**
 * Everything waiting for review, oldest first: change sets, MCP requests
 * (a plugin's asked write among them) and rules' Jira actions that ask
 * first (the review dialog's queue, the sidebar's `N to review`). `ready`
 * once every list has been read.
 */
export function useReviewQueue() {
  const sets = usePendingChangeSets();
  const requests = usePendingMcpRequests();
  const asks = useRuleAsks();
  return {
    items: reviewItems(sets.data ?? [], requests.data ?? [], asks.data ?? []),
    ready:
      sets.status === 'ready' &&
      requests.status === 'ready' &&
      asks.status === 'ready',
  };
}
