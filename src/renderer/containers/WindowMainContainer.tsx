import { useCallback } from 'react';
import type { Issue } from '../../shared/data/models';
import {
  projectEmpty,
  triageEmpty,
  untaken,
  type PageView,
} from '../../shared/pages';
import { useStore } from '../hooks/useStore';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { IssuesViewHeaderPresenter } from '../presenters/IssuesViewHeaderPresenter';
import { PlaceholderPresenter } from '../presenters/PlaceholderPresenter';
import { ActivityPageContainer } from './ActivityPageContainer';
import { AssistantPageContainer } from './AssistantPageContainer';
import { InboxPageContainer } from './InboxPageContainer';
import { IssuePageContainer } from './IssuePageContainer';
import { IssuesPageContainer } from './IssuesPageContainer';
import { RecipesPageContainer } from './RecipesPageContainer';
import { RulesPageContainer } from './RulesPageContainer';
import { WeekPageContainer } from './WeekPageContainer';

// Named gaps: filled by real screens later.
const PLACEHOLDER = [0.62, 0.78, 0.54, 0.7];

const MY_WORK_EMPTY = {
  title: 'Nothing assigned to you',
  detail: 'Issues assigned to you in Jira show up here.',
};

/** The page router: the main area for the page shown. */
export function WindowMainContainer({
  page,
  label,
}: {
  page: PageView;
  /** The shown page's name, for one without a screen yet. */
  label: string;
}) {
  const { id, pageIssue, projectKey } = page;
  const followed = useStore('projects.followed');
  const projectList = useStore('jira.projectList');
  // A project's page: Triage's issues of that project.
  const projectUntaken = useCallback(
    (issue: Issue) => issue.projectKey === projectKey && untaken(issue),
    [projectKey],
  );

  if (id === 'needs-me') return <InboxPageContainer />;
  if (id === 'my-work') {
    return (
      <IssuesPageContainer
        key="my-work"
        viewId="my-work"
        title="My work"
        list="assigned"
        withDrafts
        storageKey="relay.issues"
        loading="Loading your issues"
        empty={MY_WORK_EMPTY}
      />
    );
  }
  if (id === 'triage') {
    return (
      <IssuesPageContainer
        key="triage"
        viewId="triage"
        title="Triage"
        list="triage"
        keep={untaken}
        byProject
        storageKey="relay.triage"
        loading="Loading issues to pick up"
        empty={triageEmpty(followed)}
      />
    );
  }
  if (projectKey) {
    return (
      <IssuesPageContainer
        key={id}
        viewId={id}
        title={
          projectList?.find((p) => p.key === projectKey)?.name ?? projectKey
        }
        list="triage"
        keep={projectUntaken}
        storageKey="relay.project"
        loading="Loading issues to pick up"
        empty={projectEmpty(followed.includes(projectKey))}
      />
    );
  }
  if (id === 'week') return <WeekPageContainer />;
  if (id === 'activity') return <ActivityPageContainer />;
  if (id === 'rules') return <RulesPageContainer />;
  if (id === 'assistant') return <AssistantPageContainer />;
  if (id === 'recipes') return <RecipesPageContainer />;
  if (pageIssue) return <IssuePageContainer issueKey={pageIssue} />;
  return (
    <IssuesViewLayout
      header={<IssuesViewHeaderPresenter title={label} />}
      body={<PlaceholderPresenter lines={PLACEHOLDER} />}
    />
  );
}
