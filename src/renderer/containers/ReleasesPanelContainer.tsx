import { RELEASES_LIST } from '../../shared/data/queries';
import { statusKind } from '../../shared/workflow';
import { useIssueList } from '../data/useIssueList';
import { StatusIcon, ToneIcon } from '../primitives';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { PagePanelContainer } from './PagePanelContainer';
import { ReleasesRailContainer } from './ReleasesRailContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * The Releases page's right panel, as a release page's
 * (`ReleasePanelContainer`): `Releases` (shipped, current, next), and while
 * an issue is selected in its list, board, Timeline or calendar, that issue.
 */
export function ReleasesPanelContainer({
  selected,
}: {
  /** The issue selected in the page. */
  selected: string | null;
}) {
  const issue = useIssueList(RELEASES_LIST).data?.find(
    (row) => row.key === selected,
  );
  const page = {
    label: 'Releases',
    lead: <ToneIcon name="release" tone="sel" size="sm" />,
    body: <ReleasesRailContainer />,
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
