import { useMemo } from 'react';
import type { FilterContext } from '../../shared/issue-filters';
import { useReleaseLanes } from './useReleaseLanes';
import { useUpcomingReleases } from './useUpcomingReleases';
import { useWorkedOn } from './useWorkedOn';
import { NOT_WORKED_ON } from '../../shared/worked-on';

/**
 * What the filter bar's fields read besides the issues: Worked on's
 * windows (query `workedOn`), the upcoming releases Release's Upcoming,
 * Next and Late go by (query `releases`), and each line's Current, which
 * Next starts from (query `releaseLanes`); none until the reads arrive.
 */
export function useFilterContext(): FilterContext {
  const workedOn = useWorkedOn().data ?? NOT_WORKED_ON;
  const releases = useUpcomingReleases().data;
  const lanes = useReleaseLanes().data;
  return useMemo(
    () => ({ workedOn, releases, lanes }),
    [workedOn, releases, lanes],
  );
}
