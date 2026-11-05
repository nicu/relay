import type { Person } from '../../shared/data/models';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NO_PARAMS = {};

/** Everyone the app has seen in Jira, the most often seen first. */
export function usePeople(): ReadResult<Person[]> {
  return useDataQuery('people', NO_PARAMS);
}
