import { useMemo } from 'react';
import type { IssueDetails } from '../../shared/data/queries';
import type { EpicProgress } from '../../shared/epic';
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

/** Epics' progress (their stored children), by key; absent while unread. */
export function useEpicsProgress(
  keys: readonly string[],
): Map<string, EpicProgress> {
  const params = useMemo(() => keys.map((key) => ({ key })), [keys]);
  const read = useDataQueries('epicPage', params);
  return useMemo(() => {
    const found = new Map<string, EpicProgress>();
    read.parts.forEach((page, index) => {
      if (page && page.children.length > 0)
        found.set(keys[index], page.progress);
    });
    return found;
  }, [read.parts, keys]);
}
