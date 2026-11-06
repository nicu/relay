import { useMemo } from 'react';
import type { IssueFilters } from '../../shared/issue-filters';
import {
  filterRoadmapEpics,
  projectRoadmap,
} from '../../shared/project-roadmap';
import type { WorkedOn } from '../../shared/worked-on';
import { useDataQueries } from '../data/useDataQuery';
import { useProjectPage } from '../data/useProjectPage';
import { useCalendarPrefs } from './useCalendarPrefs';
import { useNow } from './useNow';

/**
 * A project's page data and its Roadmap at now: each epic's capsule, pace
 * and group (`projectRoadmap`). Reading it reads the epics whose issues
 * never came, so they're fetched and join as they arrive. With `shown`, the
 * epics and their issues the filters let through (`filterRoadmapEpics`);
 * without, the whole project's (the head's figures).
 */
export function useProjectRoadmap(
  projectKey: string,
  shown?: { filters: IssueFilters; workedOn: WorkedOn },
) {
  const page = useProjectPage(projectKey);
  const now = useNow();
  const { weekStartsOn } = useCalendarPrefs();
  const all = page.data?.epics;
  const filters = shown?.filters;
  const workedOn = shown?.workedOn;
  const epics = useMemo(
    () =>
      all && filters ? filterRoadmapEpics(all, filters, now, workedOn) : all,
    [all, filters, now, workedOn],
  );
  const roadmap = useMemo(
    () => (epics ? projectRoadmap(epics, { now, weekStartsOn }) : null),
    [epics, now, weekStartsOn],
  );
  // Their lists, read so they sync (the project page depends on them).
  useDataQueries(
    'epicPage',
    useMemo(
      () => (roadmap?.syncing ?? []).map((key) => ({ key })),
      [roadmap?.syncing],
    ),
  );
  return { page, epics, roadmap, now };
}
