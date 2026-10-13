import type { EpicPage } from '../../shared/data/queries';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * An epic's issues, all of them (fetched from Jira on first read, then kept
 * fresh), with their progress by status and releases.
 */
export function useEpicPage(key: string): ReadResult<EpicPage> {
  return useDataQuery('epicPage', { key });
}
