import type {
  Issue,
  IssueSearchResult,
  SearchPerson,
} from '../../shared/data/models';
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

/**
 * Stored issues whose key and summary hold every word typed, read once (a
 * menu's field): `findIssues`, a few ms where the full-text search takes
 * a third of a second on a short prefix and would hold up typing.
 */
export async function findIssuesOnce(
  text: string,
  limit = 8,
): Promise<Issue[]> {
  const snapshot = await window.relay.data.read('findIssues', {
    text: text.trim(),
    limit,
  });
  return snapshot.data ?? [];
}

/**
 * People on stored issues whose name (or a word of it) starts with `text`,
 * the most seen first: ⌘P's By… pill.
 */
export function usePeopleSearch(
  text: string,
  limit = 8,
): ReadResult<SearchPerson[]> {
  return useDataQuery('findPeople', { text: text.trim(), limit });
}
