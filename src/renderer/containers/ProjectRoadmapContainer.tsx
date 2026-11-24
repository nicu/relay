import type { ComponentProps } from 'react';
import { projectList } from '../../shared/data/queries';
import { runCommand } from '../hooks/useCommands';
import { useProjectRoadmap } from '../hooks/useProjectRoadmap';
import { MessagePresenter } from '../presenters/MessagePresenter';
import type { IssueLinkActions } from '../primitives';
import { IssueListContainer } from './IssueListContainer';
import type { TimelineFilters } from '../view-models/issuesView';
import { RoadmapContainer } from './RoadmapContainer';

/**
 * A project's Roadmap (`RoadmapContainer`): its burn-up over a row per
 * epic, each folding out its issues, and the issues in none, from the
 * project's issues and epics as its filters leave them.
 */
export function ProjectRoadmapContainer({
  projectKey,
  name,
  linkFor,
  list,
  shown,
}: {
  projectKey: string;
  /** The project's name, for its empty note. */
  name: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** The page's list props, but for its rows. */
  list: Omit<
    ComponentProps<typeof IssueListContainer>,
    'groups' | 'renderIssue'
  >;
  /** What the filter bar lets through. */
  shown: TimelineFilters;
}) {
  const { filters, context } = shown;
  const { page, epics, loose, roadmap, now } = useProjectRoadmap(projectKey, {
    filters,
    context,
  });
  const data = page.data;
  return (
    <RoadmapContainer
      epics={epics}
      loose={loose}
      // A project holds many issues: its epics start folded.
      folds={{
        storageKey: `relay.project:${projectKey}.roadmapFolds`,
        openByDefault: false,
      }}
      hasEpics={(data?.epics.length ?? 0) > 0}
      roadmap={roadmap}
      issues={data?.issues}
      historyList={projectList(projectKey)}
      now={now}
      linkFor={linkFor}
      list={list}
      shown={shown}
      empty={
        <MessagePresenter
          testId="roadmap-empty"
          title={`No epics in ${name} yet`}
          detail="The Roadmap has a row per epic, on the epic Timeline’s weeks. An epic made here or in Jira shows up after the next sync; the project’s issues are in the list and the board."
          tone="quiet"
          action={{
            label: 'New epic',
            onClick: () =>
              void runCommand('issues.create', { projectKey, type: 'epic' }),
          }}
        />
      }
    />
  );
}
