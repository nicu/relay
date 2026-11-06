import type { JqlSearchResult } from '../../shared/data/models';
import { useDataQueries } from './useDataQuery';

/**
 * JQL against the stored issues, kept to `within` (a view's issues): live
 * as they change, offline too. Nothing is read without a query; undefined
 * until the first answer.
 */
export function useJqlSearch(
  jql: string | undefined,
  within: string[],
): JqlSearchResult | undefined {
  const { parts } = useDataQueries(
    'searchJql',
    jql ? [{ jql, within, limit: Math.max(1, within.length) }] : [],
  );
  return parts[0];
}
