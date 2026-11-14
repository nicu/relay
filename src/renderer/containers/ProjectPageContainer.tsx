import { useCallback, useMemo } from 'react';
import type { Issue } from '../../shared/data/models';
import { projectList } from '../../shared/data/queries';
import { PROJECT_EMPTY } from '../../shared/pages';
import { epicsAtRisk } from '../../shared/project-roadmap';
import type { IssueFilters } from '../../shared/issue-filters';
import {
  goneQuiet,
  projectFigures,
  releaseIssues,
  unclaimed,
} from '../../shared/projects';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useProjectRoadmap } from '../hooks/useProjectRoadmap';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useStore } from '../hooks/useStore';
import { EpicHeadPresenter } from '../presenters/EpicHeadPresenter';
import { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import { epicProgressView } from '../view-models/epicPage';
import { quietGroup, unclaimedGroup } from '../view-models/issueRow';
import { IssuesPageContainer } from './IssuesPageContainer';
import { ProjectBugsContainer } from './ProjectBugsContainer';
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
  const { page: read, roadmap, now } = useProjectRoadmap(projectKey);
  const page = read.data;
  const atRisk = roadmap ? epicsAtRisk(roadmap).length : 0;
  const linkFor = useIssueLinks();
  const progress = page?.progress;
  // Its open issues nobody has picked up, pinned over the list, then those
  // nobody has updated in 60 working days (rules' calendar: days off too).
  const { workingDays, daysOff } = useCalendarPrefs();
  const pinned = useMemo(() => {
    const calendar = { workingDays, daysOff };
    return {
      holds: (issue: Issue, now: number) =>
        unclaimed(issue) || goneQuiet(issue, now, calendar),
      group: (issues: Issue[], now: number) => [
        ...unclaimedGroup(projectKey, issues.filter(unclaimed), now),
        ...quietGroup(
          projectKey,
          issues.filter((issue) => !unclaimed(issue)),
          now,
        ),
      ],
    };
  }, [projectKey, workingDays, daysOff]);
  const newIssue = useMemo(() => ({ projectKey }), [projectKey]);
  // A Release filter reaches the epics' issues done before the keep window.
  const more = useCallback(
    (filters: IssueFilters) =>
      page ? releaseIssues(page, filters.release ?? []) : [],
    [page],
  );
  // Epics whose issues are still coming, while any are.
  const epicTotal = page?.epics.length ?? 0;
  const waiting = roadmap?.syncing.length ?? 0;
  const syncing =
    waiting > 0
      ? `Syncing · ${epicTotal - waiting} of ${epicTotal} epics`
      : undefined;
  return (
    <IssuesPageContainer
      key={pageId}
      viewId={pageId}
      title={projectKey}
      list={projectList(projectKey)}
      withPeople
      more={more}
      storageKey="relay.project"
      loading="Loading the project’s issues"
      empty={PROJECT_EMPTY}
      head={{
        head: (
          <EpicHeadPresenter
            title={name}
            project
            summary={page ? projectFigures(page, { atRisk, now }) : ''}
            linkFor={linkFor}
          />
        ),
        progress: progress && progress.total > 0 && (
          <EpicProgressPresenter {...epicProgressView(progress)} />
        ),
      }}
      pinned={pinned}
      // The Roadmap first: a project's page is about its epics.
      defaultMode="timeline"
      newIssue={newIssue}
      status={syncing}
      timeline={(list, shown) => (
        <ProjectRoadmapContainer
          projectKey={projectKey}
          name={name}
          linkFor={linkFor}
          list={list}
          shown={shown}
        />
      )}
      bugs={(list) => (
        <ProjectBugsContainer projectKey={projectKey} list={list} />
      )}
    />
  );
}
