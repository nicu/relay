import type { IssueSearchResult } from '../../shared/data/models';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * Stored issues matching every word of `text` in their key, summary,
 * description or comments, best first; works offline.
 */
export function useIssueSearch(
  text: string,
  limit = 8,
): ReadResult<IssueSearchResult[]> {
  return useDataQuery('searchIssues', { text: text.trim(), limit });
}

/** The same search read once (outside a component: a menu's field). */
export async function searchIssuesOnce(
  text: string,
  limit = 8,
): Promise<IssueSearchResult[]> {
  const snapshot = await window.relay.data.read('searchIssues', {
    text: text.trim(),
    limit,
  });
  return snapshot.data ?? [];
}
