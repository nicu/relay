import type { ComponentType } from 'react';
import { CapturesPanelContainer } from './CapturesPanelContainer';
import { activityViewOf, type PageView } from '../../shared/pages';
import {
  projectList,
  releaseList,
  RELEASES_LIST,
} from '../../shared/data/queries';
import { epicTone } from '../../shared/workflow';
import { epicCursorView, useIssueCursor } from '../hooks/useIssueCursor';
import { Swatch, ToneIcon } from '../primitives';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { ActivityPanelContainer } from './ActivityPanelContainer';
import { ErrorsPanelContainer } from './ErrorsPanelContainer';
import { AssistantPanelContainer } from './AssistantPanelContainer';
import { EpicRailContainer } from './EpicRailContainer';
import { InboxDetailContainer } from './InboxDetailContainer';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { IssueRailContainer } from './IssueRailContainer';
import { HandoverReasonContainer } from './HandoverReasonContainer';
import { PageSidePanelContainer } from './PageSidePanelContainer';
import { ProjectRailContainer } from './ProjectRailContainer';
import { ReleaseRailContainer } from './ReleaseRailContainer';
import { ReleasesRailContainer } from './ReleasesRailContainer';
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
  const [cursor] = useIssueCursor();
  // A page's own pane, and the issue selected in its list, board or
  // Timeline (`PageSidePanelContainer`).
  if (pageIssue && epicPage) {
    return (
      <PageSidePanelContainer
        page={{
          label: 'Epic',
          lead: <Swatch tone={epicTone(pageIssue)} />,
          body: <EpicRailContainer issueKey={pageIssue} />,
        }}
        selected={cursor.view === epicCursorView(pageIssue) ? cursor.key : null}
        listed={{ epic: pageIssue }}
        toolsKey={pageIssue}
      />
    );
  }
  if (projectKey) {
    return (
      <PageSidePanelContainer
        page={{
          label: 'Project',
          lead: <ToneIcon name="board" tone="sel" size="sm" />,
          body: <ProjectRailContainer projectKey={projectKey} />,
        }}
        selected={listIssue}
        listed={{ list: projectList(projectKey) }}
      />
    );
  }
  if (releaseKey) {
    return (
      <PageSidePanelContainer
        page={{
          label: 'Release',
          lead: <ToneIcon name="release" tone="sel" size="sm" />,
          body: <ReleaseRailContainer releaseKey={releaseKey} />,
        }}
        selected={listIssue}
        listed={{ list: releaseList(releaseKey) }}
      />
    );
  }
  if (id === 'releases') {
    return (
      <PageSidePanelContainer
        page={{
          label: 'Releases',
          lead: <ToneIcon name="release" tone="sel" size="sm" />,
          body: <ReleasesRailContainer />,
        }}
        selected={listIssue}
        listed={{ list: RELEASES_LIST }}
      />
    );
  }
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
  if (id === 'inbox') {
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
  if (id === 'timesheet') return <WeekPanelContainer />;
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
  return (
    <SidePanelSwitchContainer
      details={(sideSwitch) => (
        <EmptyPanelPresenter kind="nothing" sideSwitch={sideSwitch} />
      )}
    />
  );
}
