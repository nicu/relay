import { releaseList } from '../../shared/data/queries';
import { statusKind } from '../../shared/workflow';
import { useIssueList } from '../data/useIssueList';
import { StatusIcon, ToneIcon } from '../primitives';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { PagePanelContainer } from './PagePanelContainer';
import { ReleaseRailContainer } from './ReleaseRailContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * A release page's right panel, as a project page's
 * (`ProjectPanelContainer`): `Release` (its own sections), while an issue
 * is selected in its list or board that issue (`PAY-776`).
 */
export function ReleasePanelContainer({
  releaseKey,
  selected,
}: {
  releaseKey: string;
  /** The issue selected in the page's list or board. */
  selected: string | null;
}) {
  // The selected issue's status from the release's list: known at once.
  const issue = useIssueList(releaseList(releaseKey)).data?.find(
    (row) => row.key === selected,
  );
  const page = {
    label: 'Release',
    lead: <ToneIcon name="release" tone="sel" size="sm" />,
    body: <ReleaseRailContainer releaseKey={releaseKey} />,
  };
  const selectedLead = issue && <StatusIcon kind={statusKind(issue.status)} />;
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
        />
      )}
    />
  );
}
