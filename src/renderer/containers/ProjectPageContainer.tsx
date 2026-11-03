import { useMemo } from 'react';
import type { Issue } from '../../shared/data/models';
import { projectList } from '../../shared/data/queries';
import { PROJECT_EMPTY } from '../../shared/pages';
import { epicsAtRisk } from '../../shared/project-roadmap';
import { projectFigures, unclaimed } from '../../shared/projects';
import { useProjectRoadmap } from '../hooks/useProjectRoadmap';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useStore } from '../hooks/useStore';
import { EpicHeadPresenter } from '../presenters/EpicHeadPresenter';
import { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import { epicProgressView } from '../view-models/epicPage';
import { unclaimedGroup } from '../view-models/issueRow';
import { IssuesPageContainer } from './IssuesPageContainer';
import { ProjectRoadmapContainer } from './ProjectRoadmapContainer';

/**
 * A project's page: everything in it, as Jira lists it, whoever has it
 * (My work's page on the `project:KEY` list), under an epic page's head:
 * its name, figures and progress over every issue in it; its Timeline is
 * the Roadmap, a row per epic.
 */
export function ProjectPageContainer({
  pageId,
  projectKey,
}: {
  pageId: string;
  projectKey: string;
}) {
  const projects = useStore('jira.projectList');
  const name = projects?.find((p) => p.key === projectKey)?.name ?? projectKey;
  const { page: read, roadmap } = useProjectRoadmap(projectKey);
  const page = read.data;
  const atRisk = roadmap ? epicsAtRisk(roadmap).length : 0;
  const linkFor = useIssueLinks();
  const progress = page?.progress;
  // Its open issues nobody has picked up, pinned over the list.
  const pinned = useMemo(
    () => ({
      holds: unclaimed,
      group: (issues: Issue[], now: number) =>
        unclaimedGroup(projectKey, issues, now),
    }),
    [projectKey],
  );
  return (
    <IssuesPageContainer
      key={pageId}
      viewId={pageId}
      title={projectKey}
      list={projectList(projectKey)}
      withPeople
      storageKey="relay.project"
      loading="Loading the project’s issues"
      empty={PROJECT_EMPTY}
      head={{
        head: (
          <EpicHeadPresenter
            title={name}
            project
            summary={page ? projectFigures(page, atRisk) : ''}
            linkFor={linkFor}
          />
        ),
        progress: progress && progress.total > 0 && (
          <EpicProgressPresenter {...epicProgressView(progress)} />
        ),
      }}
      pinned={pinned}
      timeline={(list) => (
        <ProjectRoadmapContainer
          projectKey={projectKey}
          linkFor={linkFor}
          list={list}
        />
      )}
    />
  );
}
