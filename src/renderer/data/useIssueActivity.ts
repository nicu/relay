import type { InboxEvent } from '../../shared/data/inbox';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * Every stored event on one issue (Keep history for), oldest first, Needs me and
 * hidden alike, with the rules that decided each one's level.
 */
export function useIssueActivity(key: string): ReadResult<InboxEvent[]> {
  return useDataQuery('issueActivity', { key });
}
