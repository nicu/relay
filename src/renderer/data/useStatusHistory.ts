import type { IssueListView, StatusMove } from '../../shared/data/queries';
import { useDataQuery } from './useDataQuery';

const NONE: Readonly<Record<string, StatusMove[]>> = {};

/**
 * An epic's or a project's issues' status changes from Jira's changelogs
 * (query `statusHistory`, `list`: `epic:KEY`, `project:PAY`), by key, for
 * the burn-up's status line. Read only while `enabled` (a line is chosen),
 * so Jira's changelogs aren't fetched otherwise; none until the read
 * arrives.
 */
export function useStatusHistory(
  list: IssueListView,
  enabled: boolean,
): Readonly<Record<string, StatusMove[]>> {
  return (
    useDataQuery('statusHistory', { list }, undefined, { enabled }).data ?? NONE
  );
}
