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
