import type { Inbox } from '../../shared/data/inbox';
import { useDataQuery, type ReadResult } from './useDataQuery';
import { NO_PARAMS } from '../../shared/data/params';

/** The inbox: live items, snoozed items and what was cleared today. */
export function useInbox(): ReadResult<Inbox> {
  return useDataQuery('inbox', NO_PARAMS);
}
