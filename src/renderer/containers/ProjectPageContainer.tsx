import { projectList } from '../../shared/data/queries';
import { PROJECT_EMPTY } from '../../shared/pages';
import { projectFigures } from '../../shared/projects';
import { useProjectPage } from '../data/useProjectPage';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useStore } from '../hooks/useStore';
import { EpicHeadPresenter } from '../presenters/EpicHeadPresenter';
import { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import { epicProgressView } from '../view-models/epicPage';
import { IssuesPageContainer } from './IssuesPageContainer';

/**
 * A project's page: everything in it, as Jira lists it, whoever has it
 * (My work's page on the `project:KEY` list), under an epic page's head:
 * its name, figures and progress over every issue in it.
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
  const page = useProjectPage(projectKey).data;
  const linkFor = useIssueLinks();
  const progress = page?.progress;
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
            summary={page ? projectFigures(page) : ''}
            linkFor={linkFor}
          />
        ),
        progress: progress && progress.total > 0 && (
          <EpicProgressPresenter {...epicProgressView(progress)} />
        ),
      }}
    />
  );
}
