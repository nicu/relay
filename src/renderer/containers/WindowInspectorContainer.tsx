import type { ComponentType } from 'react';
import { CapturesPanelContainer } from './CapturesPanelContainer';
import { activityViewOf, type PageView } from '../../shared/pages';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { ActivityPanelContainer } from './ActivityPanelContainer';
import { ErrorsPanelContainer } from './ErrorsPanelContainer';
import { AssistantPanelContainer } from './AssistantPanelContainer';
import { EpicPanelContainer } from './EpicPanelContainer';
import { InboxDetailContainer } from './InboxDetailContainer';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { IssueRailContainer } from './IssueRailContainer';
import { HandoverReasonContainer } from './HandoverReasonContainer';
import { ProjectPanelContainer } from './ProjectPanelContainer';
import { ReleasePanelContainer } from './ReleasePanelContainer';
import { ReleasesPanelContainer } from './ReleasesPanelContainer';
import { SkillEditorContainer } from './SkillEditorContainer';
import { PlaybookEditorContainer } from './PlaybookEditorContainer';
import { RuleEditorContainer } from './RuleEditorContainer';
import { SearchPanelContainer } from './SearchPanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';
import { TriageSuggestionsContainer } from './TriageSuggestionsContainer';
import { WeekPanelContainer } from './WeekPanelContainer';

/**
 * Over the picked issue's details on an issues page: Triage's suggestions
 * for picking it up, My work's whom it blocks.
 */
const PAGE_REASONS: Partial<
  Record<string, ComponentType<{ issueKey: string }>>
> = {
  triage: TriageSuggestionsContainer,
  'my-work': HandoverReasonContainer,
};

/** The right panel for the page shown. */
export function WindowInspectorContainer({
  page,
  inboxItemId,
  listIssue,
}: {
  page: PageView;
  inboxItemId: string | null;
  listIssue: string | null;
}) {
  const { id, pageIssue, epicPage, issuesPage, projectKey, releaseKey } = page;
  if (pageIssue && epicPage) {
    return <EpicPanelContainer epicKey={pageIssue} />;
  }
  if (projectKey) {
    return (
      <ProjectPanelContainer projectKey={projectKey} selected={listIssue} />
    );
  }
  if (releaseKey) {
    return (
      <ReleasePanelContainer releaseKey={releaseKey} selected={listIssue} />
    );
  }
  if (id === 'releases') return <ReleasesPanelContainer selected={listIssue} />;
  if (pageIssue) {
    return (
      <SidePanelSwitchContainer
        reset={pageIssue}
        details={(sideSwitch) => (
          <IssueRailContainer issueKey={pageIssue} sideSwitch={sideSwitch} />
        )}
      />
    );
  }
  if (id === 'needs-me') {
    return (
      <SidePanelSwitchContainer
        firstLabel="Issue"
        reset={inboxItemId}
        details={(sideSwitch) => (
          <InboxDetailContainer sideSwitch={sideSwitch} />
        )}
      />
    );
  }
  if (issuesPage) {
    const Reason = PAGE_REASONS[id];
    return (
      <SidePanelSwitchContainer
        firstLabel="Issue"
        reset={listIssue}
        details={(sideSwitch) => (
          <IssueInspectorContainer
            issueKey={listIssue}
            sideSwitch={sideSwitch}
            reason={Reason && listIssue && <Reason issueKey={listIssue} />}
          />
        )}
      />
    );
  }
  if (id === 'week') return <WeekPanelContainer />;
  const activityView = activityViewOf(id);
  if (activityView)
    return <ActivityPanelContainer view={activityView} listIssue={listIssue} />;
  if (id === 'errors') return <ErrorsPanelContainer />;
  if (id === 'captures') return <CapturesPanelContainer />;
  if (page.searchQuery !== null) return <SearchPanelContainer />;
  if (id === 'rules') return <RuleEditorContainer />;
  if (id === 'assistant') return <AssistantPanelContainer />;
  if (id === 'skills') return <SkillEditorContainer />;
  if (id === 'playbooks') return <PlaybookEditorContainer />;
  // A page that's gone (`PageContainer` says so): nothing beside it.
  return <EmptyPanelPresenter kind="nothing" />;
}
