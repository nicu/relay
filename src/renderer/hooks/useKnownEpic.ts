import { useMemo } from 'react';
import type { TabsView } from '../../shared/tabs';
import { knownEpic } from '../../shared/workflow';
import { useIssueList } from '../data/useIssueList';
import { useStore } from './useStore';

/**
 * The epic `key`, if issues the window already holds roll up to it: My work
 * (whose epics the sidebar lists) and the open and recent tabs (a child whose
 * breadcrumb links it). Nothing is fetched for it.
 */
export function useKnownEpic(key: string) {
  const tabs = useStore('issues.tabs') as TabsView | undefined;
  const assigned = useIssueList('assigned');
  return useMemo(
    () =>
      knownEpic(key, [
        ...Object.values(tabs?.issues ?? {}),
        ...(assigned.data ?? []),
      ]),
    [key, tabs, assigned.data],
  );
}
