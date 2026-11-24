import type { ComponentProps } from 'react';
import { releaseList } from '../../shared/data/queries';
import { useReleaseRoadmap } from '../hooks/useReleaseRoadmap';
import { MessagePresenter } from '../presenters/MessagePresenter';
import type { IssueLinkActions } from '../primitives';
import { IssueListContainer } from './IssueListContainer';
import type { TimelineFilters } from '../view-models/issuesView';
import { RoadmapContainer } from './RoadmapContainer';

/**
 * A release's Timeline (`RoadmapContainer`): its burn-up against the
 * release's first date over a row per epic holding its issues, each drawn
 * from those alone. Issues in no stored epic count in the burn-up only.
 */
export function ReleaseRoadmapContainer({
  releaseKey,
  name,
  date,
  linkFor,
  list,
  shown,
}: {
  releaseKey: string;
  /** The release's name, for its empty note. */
  name: string;
  /** Its earliest project's date: the burn-up's target. */
  date: string | null;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** The page's list props, but for its rows. */
  list: Omit<
    ComponentProps<typeof IssueListContainer>,
    'groups' | 'renderIssue'
  >;
  /** What the filter bar lets through. */
  shown: TimelineFilters;
}) {
  const roadmap = useReleaseRoadmap(releaseKey, shown);
  return (
    <RoadmapContainer
      epics={roadmap.epics}
      loose={roadmap.loose}
      // A release holds few issues: its epics start open.
      folds={{
        storageKey: `relay.release:${releaseKey}.roadmapFolds`,
        openByDefault: true,
      }}
      hasEpics={roadmap.hasEpics}
      roadmap={roadmap.roadmap}
      issues={roadmap.issues}
      historyList={releaseList(releaseKey)}
      target={date ?? undefined}
      now={roadmap.now}
      linkFor={linkFor}
      list={list}
      shown={shown}
      empty={
        <MessagePresenter
          testId="roadmap-empty"
          title={`Nothing in ${name} yet`}
          detail="The Timeline has a row per epic holding issues in this release, each with those issues under it, and the issues in no epic. Issues added to the release show up after the next sync."
          tone="quiet"
        />
      }
    />
  );
}
