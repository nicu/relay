import { useMemo } from 'react';
import type { IssueDetails } from '../../shared/data/queries';
import { useDataQueries } from './useDataQuery';

/**
 * Several stored issues at once (the issues an Assistant chat mentions),
 * by key; an issue the app doesn't hold is left out. Local reads only.
 */
export function useIssuesDetails(
  keys: readonly string[],
): Map<string, IssueDetails> {
  const params = useMemo(() => keys.map((key) => ({ key })), [keys]);
  const read = useDataQueries('issueDetails', params);
  return useMemo(() => {
    const found = new Map<string, IssueDetails>();
    // Each as it arrives: one still loading doesn't hide the others.
    read.parts.forEach((details, index) => {
      if (details) found.set(keys[index], details);
    });
    return found;
  }, [read.parts, keys]);
}
