import { useMemo } from 'react';
import type { FilterContext, IssueFilters } from '../../shared/issue-filters';
import {
  filterRoadmapEpics,
  projectRoadmap,
  roadmapLoose,
} from '../../shared/project-roadmap';

import { useReleaseRoadmapData } from '../data/useReleaseRoadmapData';
import { useCalendarPrefs } from './useCalendarPrefs';
import { useNow } from './useNow';

/**
 * A release's Timeline at now (docs/plans/releases.md): the epics holding
 * its issues, each with only those, as the filters leave them
 * (`filterRoadmapEpics`), on a Roadmap (`projectRoadmap`), and every issue
 * its burn-up counts.
 */
export function useReleaseRoadmap(
  releaseKey: string,
  shown: { filters: IssueFilters; context: FilterContext },
) {
  const read = useReleaseRoadmapData(releaseKey);
  const now = useNow();
  const { weekStartsOn } = useCalendarPrefs();
  const all = read.data?.epics;
  const { filters, context } = shown;
  const epics = useMemo(
    () => (all ? filterRoadmapEpics(all, filters, now, context) : undefined),
    [all, filters, now, context],
  );
  const children = read.data?.children;
  // Its issues in none of those epics: No epic.
  const loose = useMemo(
    () =>
      children && all
        ? roadmapLoose(children, all, filters, now, context)
        : undefined,
    [children, all, filters, now, context],
  );
  const roadmap = useMemo(
    () => (epics ? projectRoadmap(epics, { now, weekStartsOn, loose }) : null),
    [epics, now, weekStartsOn, loose],
  );
  return {
    issues: children,
    hasEpics: (all?.length ?? 0) > 0,
    epics,
    loose,
    roadmap,
    now,
  };
}
