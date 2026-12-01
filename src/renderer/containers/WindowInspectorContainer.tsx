import { CapturesPanelContainer } from './CapturesPanelContainer';
import { peekListView, type PageView } from '../../shared/pages';
import { epicTone } from '../../shared/workflow';
import { useIssueCursor } from '../hooks/useIssueCursor';
import { Swatch, ToneIcon } from '../primitives';
import { ActivityPanelContainer } from './ActivityPanelContainer';
import { ErrorsPanelContainer } from './ErrorsPanelContainer';
import { AssistantPanelContainer } from './AssistantPanelContainer';
import { EpicRailContainer } from './EpicRailContainer';
import { InboxDetailContainer } from './InboxDetailContainer';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { IssuePeekContainer } from './IssuePeekContainer';
import { IssueRailContainer } from './IssueRailContainer';
import { PagePanelContainer } from './PagePanelContainer';
import { ProjectRailContainer } from './ProjectRailContainer';
import { ReleaseRailContainer } from './ReleaseRailContainer';
import { ReleasesRailContainer } from './ReleasesRailContainer';
import { SkillEditorContainer } from './SkillEditorContainer';
import { StandupPanelContainer } from './StandupPanelContainer';
import { PlaybookEditorContainer } from './PlaybookEditorContainer';
import { RuleEditorContainer } from './RuleEditorContainer';
import { SearchPanelContainer } from './SearchPanelContainer';
import { TriageSuggestionsContainer } from './TriageSuggestionsContainer';
import { WeekPanelContainer } from './WeekPanelContainer';

/**
 * The window's right side (docs/ui-structure.md › Page layouts), by one
 * rule: a peek while one is open; else a split page's selected item, or a
 * page's rail; else nothing (the frame keeps it closed).
 */
export function WindowInspectorContainer({
  page,
  listIssue,
  peeking,
}: {
  page: PageView;
  listIssue: string | null;
  peeking: boolean;
}) {
  const [cursor] = useIssueCursor();
  const peekView = peekListView(page);
  if (peeking) {
    if (page.searchQuery !== null) return <SearchPanelContainer />;
    const key = peekView && cursor.view === peekView ? cursor.key : null;
    return <IssuePeekContainer page={page} issueKey={key} />;
  }
  const { id, pageIssue, epicPage, projectKey, releaseKey } = page;
  // A page's rail.
  if (pageIssue && epicPage) {
    return (
      <PagePanelContainer
        page={{
          label: 'Epic',
          lead: <Swatch tone={epicTone(pageIssue)} />,
          body: <EpicRailContainer issueKey={pageIssue} />,
        }}
      />
    );
  }
  if (pageIssue) {
    return (
      <PagePanelContainer
        page={{
          label: 'Details',
          body: <IssueRailContainer issueKey={pageIssue} />,
        }}
      />
    );
  }
  if (projectKey) {
    return (
      <PagePanelContainer
        page={{
          label: 'Project',
          lead: <ToneIcon name="board" tone="sel" size="sm" />,
          body: <ProjectRailContainer projectKey={projectKey} />,
        }}
      />
    );
  }
  if (releaseKey) {
    return (
      <PagePanelContainer
        page={{
          label: 'Release',
          lead: <ToneIcon name="release" tone="sel" size="sm" />,
          body: <ReleaseRailContainer releaseKey={releaseKey} />,
        }}
      />
    );
  }
  if (id === 'releases') {
    return (
      <PagePanelContainer
        page={{
          label: 'Releases',
          lead: <ToneIcon name="release" tone="sel" size="sm" />,
          body: <ReleasesRailContainer />,
        }}
      />
    );
  }
  if (id === 'activity') return <ActivityPanelContainer />;
  if (id === 'standup') {
    const key = peekView && cursor.view === peekView ? cursor.key : null;
    return <StandupPanelContainer issueKey={key} />;
  }
  if (id === 'assistant') return <AssistantPanelContainer />;
  // A split page's selected item.
  if (id === 'inbox') return <InboxDetailContainer />;
  if (id === 'triage') {
    return (
      <IssueInspectorContainer
        issueKey={listIssue}
        reason={
          listIssue && <TriageSuggestionsContainer issueKey={listIssue} />
        }
      />
    );
  }
  if (id === 'timesheet') return <WeekPanelContainer />;
  if (id === 'errors') return <ErrorsPanelContainer />;
  if (id === 'captures') return <CapturesPanelContainer />;
  if (id === 'rules') return <RuleEditorContainer />;
  if (id === 'skills') return <SkillEditorContainer />;
  if (id === 'playbooks') return <PlaybookEditorContainer />;
  // A list page with no peek, or a page that's gone: nothing beside it.
  return null;
}
