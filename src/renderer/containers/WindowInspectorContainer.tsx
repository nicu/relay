import { productView, type PageView } from '../../shared/pages';
import type { AssistantScope } from '../hooks/useAssistantSide';
import { PlaceholderPresenter } from '../presenters/PlaceholderPresenter';
import { ActivityPanelContainer } from './ActivityPanelContainer';
import { AssistantPanelContainer } from './AssistantPanelContainer';
import { EpicPanelContainer } from './EpicPanelContainer';
import { EvidencePanelContainer } from './EvidencePanelContainer';
import { InboxDetailContainer } from './InboxDetailContainer';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { IssueRailContainer } from './IssueRailContainer';
import { ProjectPanelContainer } from './ProjectPanelContainer';
import { RecipeEditorContainer } from './RecipeEditorContainer';
import { RuleEditorContainer } from './RuleEditorContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';
import { WeekPanelContainer } from './WeekPanelContainer';

// Named gap: filled by real screens later.
const PLACEHOLDER = [0.5, 0.86, 0.72];

/** The right panel for the page shown. */
export function WindowInspectorContainer({
  page,
  scope,
  inboxItemId,
  listIssue,
}: {
  page: PageView;
  /** What the side panel's Assistant is about. */
  scope: AssistantScope | null;
  inboxItemId: string | null;
  listIssue: string | null;
}) {
  const { id, pageIssue, epicPage, issuesPage, projectKey } = page;
  if (pageIssue && epicPage) {
    return <EpicPanelContainer epicKey={pageIssue} scope={scope} />;
  }
  if (projectKey) {
    return (
      <ProjectPanelContainer
        projectKey={projectKey}
        selected={listIssue}
        scope={scope}
      />
    );
  }
  if (pageIssue) {
    return (
      <SidePanelSwitchContainer
        scope={scope}
        // Another issue's page: its Details, not the Assistant.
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
        scope={scope}
        // Another item: its issue, not the Assistant (an item with a draft
        // to review opens the Assistant again: `usePanelAssistant`).
        reset={inboxItemId}
        details={(sideSwitch) => (
          <InboxDetailContainer sideSwitch={sideSwitch} />
        )}
      />
    );
  }
  if (issuesPage) {
    return (
      <SidePanelSwitchContainer
        firstLabel="Issue"
        scope={scope}
        // Another issue selected: it, not the Assistant.
        reset={listIssue}
        details={(sideSwitch) => (
          <IssueInspectorContainer
            issueKey={listIssue}
            sideSwitch={sideSwitch}
          />
        )}
      />
    );
  }
  if (id === 'week') return <WeekPanelContainer />;
  if (id === 'activity') return <ActivityPanelContainer />;
  if (id === 'rules') return <RuleEditorContainer />;
  if (id === 'assistant') return <AssistantPanelContainer />;
  if (id === 'recipes') return <RecipeEditorContainer />;
  if (productView(id)) return <EvidencePanelContainer />;
  return <PlaceholderPresenter lines={PLACEHOLDER} density="compact" />;
}
