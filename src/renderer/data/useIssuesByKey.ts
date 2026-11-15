import { useMemo } from 'react';
import type { Issue } from '../../shared/data/models';
import { useDataQuery, type ReadResult } from './useDataQuery';

/** The stored issues of these keys (query `issuesByKey`), in no order. */
export function useIssuesByKey(keys: readonly string[]): ReadResult<Issue[]> {
  // The same issues in any order are one read.
  const params = useMemo(() => ({ keys: [...new Set(keys)].sort() }), [keys]);
  return useDataQuery('issuesByKey', params);
}
