import { usePendingChangeSets } from '../data/useChangeSets';
import { usePendingMcpRequests } from '../data/useMcpRequests';
import { reviewItems } from '../view-models/review';

/**
 * Everything waiting for review, oldest first: change sets and MCP requests
 * (the review dialog's queue, the title bar's `N to review`). `ready` once
 * both lists have been read.
 */
export function useReviewQueue() {
  const sets = usePendingChangeSets();
  const requests = usePendingMcpRequests();
  return {
    items: reviewItems(sets.data ?? [], requests.data ?? []),
    ready: sets.status === 'ready' && requests.status === 'ready',
  };
}
