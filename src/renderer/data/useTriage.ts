import { useMemo } from 'react';
import type { TriageSuggestions } from '../../shared/triage/suggest';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * What the stored record suggests for picking up each of these issues
 * (query `triageSuggestions`, docs/plans/triage-suggestions.md), by key.
 */
export function useTriageSuggestions(
  keys: readonly string[],
): ReadResult<Readonly<TriageSuggestions>> {
  // The same issues in any order are one read.
  const params = useMemo(() => ({ keys: [...new Set(keys)].sort() }), [keys]);
  return useDataQuery('triageSuggestions', params);
}
