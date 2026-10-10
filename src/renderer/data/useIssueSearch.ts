import type { Issue } from '../../shared/data/models';
import { useDataQuery, type ReadResult } from './useDataQuery';

/** Local issues matching `text` by key or summary, best first; works offline. */
export function useIssueSearch(text: string, limit = 8): ReadResult<Issue[]> {
  return useDataQuery('searchIssues', { text: text.trim(), limit });
}
