import type { IssueDetails } from '../../shared/data/queries';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * One issue in full: its stored fields, description and comment thread
 * (fetched from Jira on first read, then kept fresh), and stored activity.
 * `data` is null when the issue isn't stored locally.
 */
export function useIssueDetails(key: string): ReadResult<IssueDetails | null> {
  return useDataQuery('issueDetails', { key });
}
