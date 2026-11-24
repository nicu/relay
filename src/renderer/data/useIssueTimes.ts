import { useMemo } from 'react';
import type { IssueTimes } from '../../shared/issue-times';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * When each of these issues became the user's, went into progress and
 * ended (query `issueTimes`), by key.
 */
export function useIssueTimes(
  keys: readonly string[],
): ReadResult<Readonly<Record<string, IssueTimes>>> {
  // The same issues in any order are one read.
  const params = useMemo(() => ({ keys: [...new Set(keys)].sort() }), [keys]);
  return useDataQuery('issueTimes', params);
}
