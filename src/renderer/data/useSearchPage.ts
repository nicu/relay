import type {
  CommentSearchHit,
  DocsSearchResult,
  RelatedSearch,
} from '../../shared/search-page';
import { useDataQuery, type ReadResult } from './useDataQuery';

// The Search page's own reads (docs/plans/shell-redesign.md › 5); its issues
// are `useIssueSearch`'s, its commits and code `useKnowledgeSearch`'s.

/** Stored comments and descriptions holding the words, each with its line. */
export function useSearchComments(
  text: string,
): ReadResult<CommentSearchHit[]> {
  return useDataQuery('searchComments', { text: text.trim() });
}

/** Stored issues near the words in meaning (with the search model). */
export function useSearchRelated(text: string): ReadResult<RelatedSearch> {
  return useDataQuery('searchRelated', { text: text.trim() });
}

/** Fetched docs and decision records holding the words. */
export function useSearchDocs(text: string): ReadResult<DocsSearchResult> {
  return useDataQuery('searchDocs', { text: text.trim() });
}
