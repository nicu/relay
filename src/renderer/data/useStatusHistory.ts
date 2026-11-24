import type { IssueListView, StatusMove } from '../../shared/data/queries';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * An epic's or a project's issues' status changes from Jira's changelogs
 * (query `statusHistory`, `list`: `epic:KEY`, `project:PAY`), by key, for
 * the burn-up's status line. Read only while `enabled` (a line is chosen),
 * so Jira's changelogs aren't fetched otherwise.
 */
export function useStatusHistory(
  list: IssueListView,
  enabled: boolean,
): ReadResult<Readonly<Record<string, StatusMove[]>>> {
  return useDataQuery('statusHistory', { list }, undefined, { enabled });
}
