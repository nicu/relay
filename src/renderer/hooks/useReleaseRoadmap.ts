import { useMemo } from 'react';
import type { IssueFilters } from '../../shared/issue-filters';
import {
  filterRoadmapEpics,
  projectRoadmap,
} from '../../shared/project-roadmap';
import type { WorkedOn } from '../../shared/worked-on';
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
  shown: { filters: IssueFilters; workedOn: WorkedOn },
) {
  const read = useReleaseRoadmapData(releaseKey);
  const now = useNow();
  const { weekStartsOn } = useCalendarPrefs();
  const all = read.data?.epics;
  const { filters, workedOn } = shown;
  const epics = useMemo(
    () => (all ? filterRoadmapEpics(all, filters, now, workedOn) : undefined),
    [all, filters, now, workedOn],
  );
  const roadmap = useMemo(
    () => (epics ? projectRoadmap(epics, { now, weekStartsOn }) : null),
    [epics, now, weekStartsOn],
  );
  return {
    issues: read.data?.children,
    hasEpics: (all?.length ?? 0) > 0,
    epics,
    roadmap,
    now,
  };
}
