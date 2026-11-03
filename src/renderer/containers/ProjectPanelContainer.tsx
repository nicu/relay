import { projectList } from '../../shared/data/queries';
import { statusKind } from '../../shared/workflow';
import { useIssueList } from '../data/useIssueList';
import type { AssistantScope } from '../hooks/useAssistantSide';
import { StatusIcon, ToneIcon } from '../primitives';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { PagePanelContainer } from './PagePanelContainer';
import { ProjectRailContainer } from './ProjectRailContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * A project page's right panel, as an epic page's (`EpicPanelContainer`):
 * `Project` (its own sections), while an issue is selected in its list or
 * board that issue (`PAY-776`), and `✦ Assistant`.
 */
export function ProjectPanelContainer({
  projectKey,
  selected,
  scope,
}: {
  projectKey: string;
  /** The issue selected in the page's list or board. */
  selected: string | null;
  scope: AssistantScope | null;
}) {
  // The selected issue's status from the project's list: known at once.
  const issue = useIssueList(projectList(projectKey)).data?.find(
    (row) => row.key === selected,
  );
  const page = {
    label: 'Project',
    lead: <ToneIcon name="board" tone="sel" size="sm" />,
    body: <ProjectRailContainer projectKey={projectKey} />,
  };
  const selectedLead = issue && <StatusIcon kind={statusKind(issue.status)} />;
  return (
    <SidePanelSwitchContainer
      scope={scope}
      panes={pagePanes(page, selected, selectedLead)}
      preferred="issue"
      reset={selected}
      details={(sideSwitch, pane) => (
        <PagePanelContainer
          switched={{ sideSwitch, shown: pane as PagePane }}
          page={page}
          selected={selected}
          selectedLead={selectedLead}
        />
      )}
    />
  );
}
