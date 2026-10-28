import { useDeferredValue, useMemo } from 'react';
import type { AnalyzerInput, AnalyzerPreview } from '../../shared/analyzer';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * Develop › Analyzer: the text as the analyzer reads it, again as it's
 * typed (deferred, so typing stays quick). Dates resolve against the hour
 * the page opened, so a reading holds still while it's typed.
 */
export function useAnalyzerPreview(
  input: Omit<AnalyzerInput, 'sentAt'>,
): ReadResult<AnalyzerPreview> {
  const deferred = useDeferredValue(input);
  const sentAt = useMemo(() => {
    const now = new Date();
    now.setMinutes(0, 0, 0);
    return now.getTime();
  }, []);
  const params = useMemo(() => ({ ...deferred, sentAt }), [deferred, sentAt]);
  return useDataQuery('analyzerPreview', params);
}
