import type {
  IssueCode,
  SearchHit,
  SearchResult,
} from '../../shared/knowledge/api';
import type { IssueEvidence } from '../../shared/knowledge/evidence';
import { useDataQuery, type ReadResult } from './useDataQuery';

// Product knowledge's reads (docs/plans/product-knowledge.md). All local:
// an index run changes the `knowledge` topic, and they read again.

/** An issue's code: commits naming it, files, releases, related issues; null when unread. */
export function useKnowledgeIssueCode(
  key: string,
): ReadResult<IssueCode | null> {
  return useDataQuery('knowledgeIssueCode', { key });
}

/** Passages (of these kinds only, when given) and files matching `text`. */
export function useKnowledgeSearch(
  text: string,
  kinds?: SearchHit['kind'][],
): ReadResult<SearchResult> {
  return useDataQuery('knowledgeSearch', kinds ? { text, kinds } : { text });
}

/**
 * An issue's evidence from its code (docs/plans/product-knowledge.md › 10):
 * possible regressions, the work that changed the same files, its test changes;
 * null when unread.
 */
export function useKnowledgeIssueEvidence(
  key: string,
): ReadResult<IssueEvidence | null> {
  return useDataQuery('knowledgeIssueEvidence', { key });
}
