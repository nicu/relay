import type { DocSources } from '../../shared/docs/reads';
import { useDataQuery, type ReadResult } from './useDataQuery';

// Doc sources' reads (docs/plans/doc-sources.md). Local: adding, removing
// or fetching a doc changes the `knowledge` topic, and they read again.

/** A project's docs and every doc's last fetch. */
export function useDocSources(project: string): ReadResult<DocSources> {
  return useDataQuery('docSources', { project });
}
