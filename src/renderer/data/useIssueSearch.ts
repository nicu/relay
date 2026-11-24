import type { Issue, IssueSearchResult } from '../../shared/data/models';
import { readOnce } from './client';
import { itemsOf } from './client';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * Stored issues matching every word of `text` in their key, summary,
 * description or comments, best first; works offline.
 */
export function useIssueSearch(
  text: string,
  limit = 8,
): ReadResult<IssueSearchResult[]> {
  return useDataQuery('searchIssues', { text: text.trim(), limit }, itemsOf);
}

/**
 * Stored issues whose key and summary hold every word typed, read once (a
 * menu's field): `findIssues`, a few ms where the full-text search takes
 * a third of a second on a short prefix and would hold up typing.
 */
export async function findIssuesOnce(
  text: string,
  limit = 8,
): Promise<Issue[]> {
  return (
    (await readOnce('findIssues', { text: text.trim(), limit }))?.items ?? []
  );
}
