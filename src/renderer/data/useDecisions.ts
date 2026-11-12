import type { Decision } from '../../shared/decisions';
import { readOnce } from './client';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * An epic's decision record, newest first (docs/plans/decision-record.md):
 * its rail's Decisions. Local only.
 */
export function useDecisions(epicKey: string): ReadResult<Decision[]> {
  return useDataQuery('decisions', { epicKey });
}

/** An epic's decisions, read once (outside a component: a command). */
export const readDecisions = (epicKey: string) =>
  readOnce('decisions', { epicKey });
