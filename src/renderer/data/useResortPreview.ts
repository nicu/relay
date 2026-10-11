import type { ResortPreview } from '../../shared/data/rules';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NO_PARAMS = {};

/** What re-sorting stored events with the current rules would change. */
export function useResortPreview(): ReadResult<ResortPreview> {
  return useDataQuery('resortPreview', NO_PARAMS);
}
