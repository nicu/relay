import type { Capture } from '../../shared/captures';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * What the browser bridge captured (docs/plans/browser-bridge.md ›
 * Captures): screenshots, network recordings and videos, newest first.
 */
export function useCaptures(): ReadResult<Capture[]> {
  return useDataQuery('captures', undefined);
}
