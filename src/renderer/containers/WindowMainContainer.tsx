import { Activity, useCallback } from 'react';
import { CapturesPageContainer } from './CapturesPageContainer';
import {
  currentPage,
  PAGE_NAMES,
  pageView,
  type PageView,
} from '../../shared/pages';
import { pageOf, type Tab, type TabsView } from '../../shared/tabs';
import { useTabSnapshots } from '../hooks/useTabSnapshots';
import { keptTabs } from '../view-models/keepAlive';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { IssuesViewHeaderPresenter } from '../presenters/IssuesViewHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { runCommand } from '../hooks/useCommands';
import { ActivityPageContainer } from './ActivityPageContainer';
import { AssistantPageContainer } from './AssistantPageContainer';
import { ErrorsPageContainer } from './ErrorsPageContainer';
import { InboxPageContainer } from './InboxPageContainer';
import { IssuePageContainer } from './IssuePageContainer';
import { MyWorkContainer } from './MyWorkContainer';
import { ProjectPageContainer } from './ProjectPageContainer';
import { ReleasePageContainer } from './ReleasePageContainer';
import { ReleasesPageContainer } from './ReleasesPageContainer';
import { SkillsPageContainer } from './SkillsPageContainer';
import { PlaybooksPageContainer } from './PlaybooksPageContainer';
import { RulesPageContainer } from './RulesPageContainer';
import { SearchPageContainer } from './SearchPageContainer';
import { StandupViewContainer } from './StandupViewContainer';
import { TriagePageContainer } from './TriagePageContainer';
import { WeekPageContainer } from './WeekPageContainer';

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
  const { id, pageIssue, projectKey, releaseKey } = page;

  if (id === 'needs-me') return <InboxPageContainer />;
  if (id === 'my-work') return <MyWorkContainer key="my-work" />;
  if (id === 'triage') return <TriagePageContainer />;
  if (id === 'releases') return <ReleasesPageContainer />;
  if (projectKey) {
    return (
      <ProjectPageContainer key={id} pageId={id} projectKey={projectKey} />
    );
  }
  if (releaseKey) {
    return (
      <ReleasePageContainer key={id} pageId={id} releaseKey={releaseKey} />
    );
  }
  if (id === 'week') return <WeekPageContainer />;
  if (id === 'activity') return <ActivityPageContainer />;
  // My work's Standup view: a page of its own, so a tab keeps it.
  if (id === 'standup') return <StandupViewContainer />;
  if (id === 'errors') return <ErrorsPageContainer />;
  if (id === 'captures') return <CapturesPageContainer />;
  if (page.searchQuery !== null)
    return <SearchPageContainer query={page.searchQuery} />;
  if (id === 'rules') return <RulesPageContainer />;
  if (id === 'assistant') return <AssistantPageContainer />;
  if (id === 'skills') return <SkillsPageContainer />;
  if (id === 'playbooks') return <PlaybooksPageContainer />;
  if (pageIssue) return <IssuePageContainer issueKey={pageIssue} />;
  // A page that's gone (a tab or a link kept from before): what replaced it,
  // else Inbox, one click away.
  const now = currentPage(id);
  const to = now === id ? 'needs-me' : now;
  return (
    <IssuesViewLayout
      header={<IssuesViewHeaderPresenter title={label} />}
      body={
        <MessagePresenter
          testId="page-gone"
          title="This page isn’t here any more"
          detail={
            to === 'needs-me'
              ? 'It was removed or renamed.'
              : `It’s part of ${PAGE_NAMES[to]?.title ?? to} now.`
          }
          action={{
            label: `Go to ${PAGE_NAMES[to]?.title ?? 'Inbox'}`,
            onClick: () => void runCommand('nav.open', { page: to }),
          }}
        />
      }
    />
  );
}
