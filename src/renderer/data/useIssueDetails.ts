import type { IssueDetails, IssueFields } from '../../shared/data/queries';
import { readOnce } from './client';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * One issue in full: its stored fields, description and comment thread
 * (fetched from Jira on first read, then kept fresh), and stored activity.
 * `data` is null when the issue isn't stored locally.
 */
export function useIssueDetails(key: string): ReadResult<IssueDetails | null> {
  return useDataQuery('issueDetails', { key });
}

/**
 * One value of an issue without its thread or history: `select` picks it
 * from the fields (or null when the issue isn't stored).
 */
export function useIssueField<S>(
  key: string,
  select: (fields: IssueFields | null) => S,
): ReadResult<S> {
  return useDataQuery('issueFields', { key }, select);
}

/** One issue's fields, read once (outside a component: a menu action). */
export const readIssueFields = (key: string) =>
  readOnce('issueFields', { key });

/** One issue in full, read once, for what `readIssueFields` leaves out. */
export const readIssueDetails = (key: string) =>
  readOnce('issueDetails', { key });
