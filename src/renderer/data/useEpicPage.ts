import type { EpicChild, EpicPage } from '../../shared/data/queries';
import type { EpicProgress } from '../../shared/epic';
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

/**
 * An epic's progress from what's stored, never asking Jira (a hover's
 * preview mustn't add requests); `enabled: false` reads nothing.
 */
export function useStoredEpicProgress(
  key: string,
  enabled: boolean,
): ReadResult<EpicProgress> {
  return useDataQuery('epicPage', { key }, (page) => page.progress, {
    enabled,
    sync: false,
  });
}

/** The epic's issues were never fetched and a fetch is running now. */
export function epicIssuesLoading(epic: ReadResult<EpicPage>) {
  const never = epic.syncedAt === null && !epic.data?.children.length;
  return epic.status === 'loading' || (never && epic.refreshing);
}
