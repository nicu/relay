import { Activity, useCallback } from 'react';
import {
  activityViewOf,
  pageView,
  triageEmpty,
  untaken,
  type PageView,
} from '../../shared/pages';
import { pageOf, type Tab, type TabsView } from '../../shared/tabs';
import { useStore } from '../hooks/useStore';
import { useTabSnapshots } from '../hooks/useTabSnapshots';
import { keptTabs } from '../view-models/keepAlive';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { IssuesViewHeaderPresenter } from '../presenters/IssuesViewHeaderPresenter';
import { PlaceholderPresenter } from '../presenters/PlaceholderPresenter';
import { ActivityPageContainer } from './ActivityPageContainer';
import { AssistantPageContainer } from './AssistantPageContainer';
import { ErrorsPageContainer } from './ErrorsPageContainer';
import { InboxPageContainer } from './InboxPageContainer';
import { IssuePageContainer } from './IssuePageContainer';
import { IssuesPageContainer } from './IssuesPageContainer';
import { IssueTimesTimelineContainer } from './IssueTimesTimelineContainer';
import { ProjectPageContainer } from './ProjectPageContainer';
import { SkillsPageContainer } from './SkillsPageContainer';
import { RulesPageContainer } from './RulesPageContainer';
import { SearchPageContainer } from './SearchPageContainer';
import { WeekPageContainer } from './WeekPageContainer';

// Named gaps: filled by real screens later.
const PLACEHOLDER = [0.62, 0.78, 0.54, 0.7];

const MY_WORK_EMPTY = {
  title: 'Nothing assigned to you',
  detail: 'Issues assigned to you in Jira show up here.',
};

/**
 * The main area: the shown tab's page, and the tabs shown just before it
 * kept mounted but hidden in `<Activity>` (preference `tabsKeptAlive`: no
 * effects, no renders while hidden), so going back to one is instant. A tab
 * not kept comes back from its snapshot (`useTabSnapshots`).
 */
export function WindowMainContainer({
  page,
  label,
  tabs,
  activeTab,
  recentTabs,
  keptAlive,
  typeOf,
}: {
  page: PageView;
  /** The shown page's name, for one without a screen yet. */
  label: string;
  tabs: TabsView;
  activeTab: Tab | null;
  /** Open tabs shown lately, newest first. */
  recentTabs: readonly string[];
  keptAlive: number;
  typeOf: (key: string) => string | undefined;
}) {
  const root = useCallback(
    () => document.querySelector('[data-testid="window-frame-main"]'),
    [],
  );
  useTabSnapshots(
    activeTab?.id ?? null,
    tabs.tabs.map((t) => t.id),
    root,
  );
  if (!activeTab || keptAlive <= 1) {
    return <PageContainer key={activeTab?.id} page={page} label={label} />;
  }
  return keptTabs(activeTab.id, recentTabs, keptAlive).map((id) => {
    const tab = tabs.tabs.find((t) => t.id === id);
    if (!tab) return null;
    const shown = id === activeTab.id;
    return (
      <Activity key={id} mode={shown ? 'visible' : 'hidden'}>
        <PageContainer
          page={shown ? page : pageView(pageOf(tab), typeOf)}
          label={label}
        />
      </Activity>
    );
  });
}

/** The page router: one page by its id. */
function PageContainer({
  page,
  label,
}: {
  page: PageView;
  /** The page's name, for one without a screen yet. */
  label: string;
}) {
  const { id, pageIssue, projectKey } = page;
  const followed = useStore('projects.followed');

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
        // How long each issue has been yours and in progress.
        timeline={(list, _shown, rows) => (
          <IssueTimesTimelineContainer list={list} rows={rows} />
        )}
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
      <ProjectPageContainer key={id} pageId={id} projectKey={projectKey} />
    );
  }
  if (id === 'week') return <WeekPageContainer />;
  const activityView = activityViewOf(id);
  if (activityView) return <ActivityPageContainer view={activityView} />;
  if (id === 'errors') return <ErrorsPageContainer />;
  if (page.searchQuery !== null)
    return <SearchPageContainer query={page.searchQuery} />;
  if (id === 'rules') return <RulesPageContainer />;
  if (id === 'assistant') return <AssistantPageContainer />;
  if (id === 'skills') return <SkillsPageContainer />;
  if (pageIssue) return <IssuePageContainer issueKey={pageIssue} />;
  return (
    <IssuesViewLayout
      header={<IssuesViewHeaderPresenter title={label} />}
      body={<PlaceholderPresenter lines={PLACEHOLDER} />}
    />
  );
}
