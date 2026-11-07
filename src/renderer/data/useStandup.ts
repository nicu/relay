import type { Issue } from '../../shared/data/models';
import type { Standup } from '../../shared/standup';
import { useDataQuery, type ReadResult } from './useDataQuery';

/** A day's standup notes (YYYY-MM-DD), made from the activity (docs/plans/standup.md). */
export function useStandup(date: string): ReadResult<Standup> {
  return useDataQuery('standup', { date });
}

/** A day's standup issues as stored, each once, to draw as My work does. */
export function useStandupIssues(date: string): ReadResult<Issue[]> {
  return useDataQuery('standupIssues', { date });
}
