import { epicTone, statusKind } from '../../shared/workflow';
import { useEpicPage } from '../data/useEpicPage';
import { epicCursorView, useIssueCursor } from '../hooks/useIssueCursor';
import { StatusIcon, Swatch } from '../primitives';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { EpicRailContainer } from './IssueRailContainer';
import { PagePanelContainer } from './PagePanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * An epic page's right panel, under one switch: `Epic` (its own sections)
 * and, while an issue is selected in its list or board, that issue
 * (`PAY-776`).
 */
export function EpicPanelContainer({ epicKey }: { epicKey: string }) {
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
    about: epicKey,
  };
  const selectedLead = child && <StatusIcon kind={statusKind(child.status)} />;
  return (
    <SidePanelSwitchContainer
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
