import type { Capture, CaptureSummary } from '../../shared/capture';
import { useDataQuery, type ReadResult } from './useDataQuery';

// Captures' reads (docs/plans/capture.md). All local, plain text only: a
// capture's change announces the `captures` topic, and they read again.

/** Captures newest first; with `issueKey`, those linked to it (the rail's). */
export function useCaptures(issueKey?: string): ReadResult<CaptureSummary[]> {
  return useDataQuery('captures', issueKey ? { issueKey } : {});
}

/** One capture in full; null when it's gone. */
export function useCapture(id: string): ReadResult<Capture | null> {
  return useDataQuery('capture', { id });
}
