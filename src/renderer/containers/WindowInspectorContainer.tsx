import { CapturesPanelContainer } from './CapturesPanelContainer';
import { peekListView, type PageView } from '../../shared/pages';
import { ToneIcon } from '../primitives';
import { useIssueCursor } from '../hooks/useIssueCursor';
import { ActivityPanelContainer } from './ActivityPanelContainer';
import { ErrorsPanelContainer } from './ErrorsPanelContainer';
import { AssistantPanelContainer } from './AssistantPanelContainer';
import { InboxDetailContainer } from './InboxDetailContainer';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { IssuePeekContainer } from './IssuePeekContainer';
import { IssueRailContainer } from './IssueRailContainer';
import { PagePanelContainer } from './PagePanelContainer';
import { SkillEditorContainer } from './SkillEditorContainer';
import { PlaybookEditorContainer } from './PlaybookEditorContainer';
import { RuleEditorContainer } from './RuleEditorContainer';
import { SearchPanelContainer } from './SearchPanelContainer';
import { TriageSuggestionsContainer } from './TriageSuggestionsContainer';
import { WeekPanelContainer } from './WeekPanelContainer';
import { ReleasesRailContainer } from './ReleasesRailContainer';

/**
 * The window's right side (docs/ui-structure.md › Page layouts), by one
 * rule: a peek while one is open; else a split page's selected item, or an
 * issue's Details, Activity's dot or the Assistant's context; else nothing
 * (the frame keeps it closed). Other pages' details are in the page.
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
  const { id, pageIssue } = page;
  // A page's rail: an issue's Details (an epic's are in its page).
  if (pageIssue && !page.epicPage) {
    return (
      <PagePanelContainer
        page={{
          label: 'Details',
          body: <IssueRailContainer issueKey={pageIssue} />,
        }}
      />
    );
  }
  if (id === 'activity') return <ActivityPanelContainer />;
  if (id === 'assistant') return <AssistantPanelContainer />;
  if (id === 'timesheet') return <WeekPanelContainer />;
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
  if (id === 'errors') return <ErrorsPanelContainer />;
  if (id === 'captures') return <CapturesPanelContainer />;
  if (id === 'rules') return <RuleEditorContainer />;
  if (id === 'skills') return <SkillEditorContainer />;
  if (id === 'playbooks') return <PlaybookEditorContainer />;
  // A list page with no peek, or a page that's gone: nothing beside it.
  return null;
}
