import { useMemo } from 'react';
import type { ErrorSource, ErrorsPage } from '../../shared/errors';
import { useDataQuery, type ReadResult } from './useDataQuery';

/** One error, by id (the Errors page's panel). */
export function useError(id: number | null): ReadResult<ErrorsPage> {
  const params = useMemo(() => ({ id: id ?? -1 }), [id]);
  return useDataQuery('errors', params);
}

/** The error log's newest page, newest first, from one source or all. */
export function useErrors(source: ErrorSource | null): ReadResult<ErrorsPage> {
  const params = useMemo(() => (source ? { source } : {}), [source]);
  return useDataQuery('errors', params);
}
