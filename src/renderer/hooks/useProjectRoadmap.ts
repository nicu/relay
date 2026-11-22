import { useMemo } from 'react';
import type { FilterContext, IssueFilters } from '../../shared/issue-filters';
import {
  filterRoadmapEpics,
  projectRoadmap,
  roadmapLoose,
} from '../../shared/project-roadmap';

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
  shown?: { filters: IssueFilters; context: FilterContext },
) {
  const page = useProjectPage(projectKey);
  const now = useNow();
  const { weekStartsOn } = useCalendarPrefs();
  const all = page.data?.epics;
  const filters = shown?.filters;
  const context = shown?.context;
  const epics = useMemo(
    () =>
      all && filters ? filterRoadmapEpics(all, filters, now, context) : all,
    [all, filters, now, context],
  );
  // On the Timeline (`shown`), its issues in none of its epics: No epic.
  const issues = page.data?.issues;
  const loose = useMemo(
    () =>
      issues && all && filters
        ? roadmapLoose(issues, all, filters, now, context)
        : undefined,
    [issues, all, filters, now, context],
  );
  const roadmap = useMemo(
    () => (epics ? projectRoadmap(epics, { now, weekStartsOn, loose }) : null),
    [epics, now, weekStartsOn, loose],
  );
  // Their lists, read so they sync (the project page depends on them).
  useDataQueries(
    'epicPage',
    useMemo(
      () => (roadmap?.syncing ?? []).map((key) => ({ key })),
      [roadmap?.syncing],
    ),
  );
  return { page, epics, loose, roadmap, now };
}
