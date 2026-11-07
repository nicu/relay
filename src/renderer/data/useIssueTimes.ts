import { useMemo } from 'react';
import type { IssueTimes } from '../../shared/issue-times';
import { useDataQuery } from './useDataQuery';

const NONE: Readonly<Record<string, IssueTimes>> = {};

/**
 * When each of these issues became the user's, went into progress and
 * ended (query `issueTimes`), by key; none until the read arrives.
 */
export function useIssueTimes(
  keys: readonly string[],
): Readonly<Record<string, IssueTimes>> {
  // The same issues in any order are one read.
  const params = useMemo(() => ({ keys: [...new Set(keys)].sort() }), [keys]);
  return useDataQuery('issueTimes', params).data ?? NONE;
}
