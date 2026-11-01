import type { Issue } from '../../shared/data/models';
import type { IssueListView } from '../../shared/data/queries';
import { readOnce } from './client';
import { useDataQuery, type ReadResult } from './useDataQuery';

/** Issues in one of the app's lists, most recently updated first. */
export function useIssueList(view: IssueListView): ReadResult<Issue[]> {
  return useDataQuery('issueList', { view });
}

/** One of the app's lists, read once (outside a component: a menu's rows). */
export const readIssueList = (view: IssueListView) =>
  readOnce('issueList', { view });
