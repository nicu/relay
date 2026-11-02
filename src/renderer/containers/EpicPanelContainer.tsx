import { epicTone, statusKind } from '../../shared/workflow';
import { useEpicPage } from '../data/useEpicPage';
import type { AssistantScope } from '../hooks/useAssistantSide';
import { epicCursorView, useIssueCursor } from '../hooks/useIssueCursor';
import { StatusIcon, Swatch } from '../primitives';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { EpicRailContainer } from './IssueRailContainer';
import { PagePanelContainer } from './PagePanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * An epic page's right panel, under one switch: `Epic` (its own sections),
 * while an issue is selected in its list or board that issue (`PAY-776`),
 * and `✦ Assistant` (about the selected issue, else the epic).
 */
export function EpicPanelContainer({
  epicKey,
  scope,
}: {
  epicKey: string;
  scope: AssistantScope | null;
}) {
  const [cursor] = useIssueCursor();
  const selected = cursor.view === epicCursorView(epicKey) ? cursor.key : null;
  // The selected issue's status from the epic's list: known at once.
  const child = useEpicPage(epicKey).data?.children.find(
    (issue) => issue.key === selected,
  );
  const page = {
    label: 'Epic',
    lead: <Swatch tone={epicTone(epicKey)} />,
    body: <EpicRailContainer issueKey={epicKey} />,
  };
  const selectedLead = child && <StatusIcon kind={statusKind(child.status)} />;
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
          toolsKey={epicKey}
        />
      )}
    />
  );
}
