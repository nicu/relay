import { useMemo } from 'react';
import type { TriageSuggestions } from '../../shared/triage/suggest';
import type { WaitingOn } from '../../shared/waiting';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NONE: Readonly<TriageSuggestions> = {};

/**
 * What the stored record suggests for picking up each of these issues
 * (query `triageSuggestions`, docs/plans/triage-suggestions.md), by key;
 * none until the read arrives.
 */
export function useTriageSuggestions(
  keys: readonly string[],
): Readonly<TriageSuggestions> {
  // The same issues in any order are one read.
  const params = useMemo(() => ({ keys: [...new Set(keys)].sort() }), [keys]);
  return useDataQuery('triageSuggestions', params).data ?? NONE;
}

/** Whom an issue waits on and who else knows its code (Inbox's Quiet reviewer). */
export function useWaitingOn(key: string): ReadResult<WaitingOn | null> {
  return useDataQuery('waitingOn', { key });
}
