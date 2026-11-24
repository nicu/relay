import type {
  CommentSearchHit,
  DecisionSearchMatch,
} from '../../shared/search-page';
import { itemsOf } from './client';
import { useDataQuery, type ReadResult } from './useDataQuery';

// The Search page's own reads (docs/plans/shell-redesign.md › 5); its issues
// are `useIssueSearch`'s.

/** Stored comments and descriptions holding the words, each with its line. */
export function useSearchComments(
  text: string,
): ReadResult<CommentSearchHit[]> {
  return useDataQuery('searchComments', { text: text.trim() }, itemsOf);
}

/** Decision records holding the words. */
export function useSearchDecisions(
  text: string,
): ReadResult<DecisionSearchMatch[]> {
  return useDataQuery('searchDecisions', { text: text.trim() });
}
