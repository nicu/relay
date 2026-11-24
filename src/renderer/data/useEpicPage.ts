import type { EpicChild, EpicPage } from '../../shared/data/queries';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * An epic's issues, all of them (fetched from Jira on first read, then kept
 * fresh), with their progress by status and releases.
 */
export function useEpicPage(key: string): ReadResult<EpicPage> {
  return useDataQuery('epicPage', { key });
}

/** An epic's issues alone, from the same read: an issue view's `read`. */
export function useEpicChildren(key: string): ReadResult<EpicChild[]> {
  return useDataQuery('epicPage', { key }, (page) => page.children);
}

/** The epic's issues were never fetched and a fetch is running now. */
export function epicIssuesLoading(epic: ReadResult<EpicPage>) {
  const never = epic.syncedAt === null && !epic.data?.children.length;
  return epic.status === 'loading' || (never && epic.refreshing);
}
