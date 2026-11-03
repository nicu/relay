import { useMemo } from 'react';
import { projectRoadmap } from '../../shared/project-roadmap';
import { useDataQueries } from '../data/useDataQuery';
import { useProjectPage } from '../data/useProjectPage';
import { useCalendarPrefs } from './useCalendarPrefs';
import { useNow } from './useNow';

/**
 * A project's page data and its Roadmap at now: each epic's capsule, pace
 * and group (`projectRoadmap`). Reading it reads the epics whose issues
 * never came, so they're fetched and join as they arrive.
 */
export function useProjectRoadmap(projectKey: string) {
  const page = useProjectPage(projectKey);
  const now = useNow();
  const { weekStartsOn } = useCalendarPrefs();
  const epics = page.data?.epics;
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
  return { page, roadmap, now };
}
