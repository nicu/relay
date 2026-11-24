import type { ReactNode } from 'react';
import { issueTypeKind } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand } from '../hooks/useCommands';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useRailFieldEditor } from '../hooks/useRailFieldEditor';
import { useStore } from '../hooks/useStore';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { HeaderBar, Loader } from '../primitives';
import { issueFieldViews } from '../view-models/issueRail';
import { EpicRail } from './EpicRailContainer';
import { IssueRailSectionsContainer } from './IssueRailSectionsContainer';
import { issueKeyProject } from '../../shared/issue-key';

export { EpicRailContainer } from './EpicRailContainer';

/**
 * The issue page's right panel: Details, Development (from Jira's dev tool
 * integration), Links (Jira's, yours, and those in the text) and Related.
 * An epic's: Releases (its issues' fix versions), Details, Development and
 * Links. `sideSwitch` (the side panel's switch) heads it.
 * An epic's page shows its rail in `PageSidePanelContainer` instead.
 */
export function IssueRailContainer({
  issueKey,
  sideSwitch,
}: {
  issueKey: string | null;
  sideSwitch?: ReactNode;
}) {
  if (!issueKey) return <EmptyPanelPresenter kind="issue" />;
  return (
    <IssueRail key={issueKey} issueKey={issueKey} sideSwitch={sideSwitch} />
  );
}

function IssueRail({
  issueKey,
  sideSwitch,
}: {
  issueKey: string;
  sideSwitch?: ReactNode;
}) {
  const details = useIssueDetails(issueKey);
  const data = details.data;
  const editor = useRailFieldEditor(issueKey);
  const { offScreen } = useStore('jira.siteFields');
  const phase = useLoaderVisible(
    !data && (details.status === 'loading' || details.refreshing),
  );
  // Under the switch's header, when it has one.
  const framed = (body: ReactNode) =>
    sideSwitch ? (
      <DetailPanelLayout
        bare
        header={<HeaderBar dense tabs={sideSwitch} />}
        body={body}
      />
    ) : (
      body
    );
  if (!data || phase !== 'content') {
    return framed(
      phase === 'loader' ? (
        <Loader size="panel" label="Loading issue…" />
      ) : null,
    );
  }
  if (issueTypeKind(data.issue.type) === 'epic') {
    return framed(<EpicRail issueKey={issueKey} data={data} />);
  }
  return framed(
    <IssueRailSectionsContainer
      issueKey={issueKey}
      data={data}
      fields={issueFieldViews(data, {
        change: (command) => () =>
          void runCommand(command, { key: data.issue.key }),
        editor,
        openRelease: (name) => void runCommand('releases.open', { name }),
        offScreen: offScreen[issueKeyProject(data.issue.key)],
      })}
      related
    />,
  );
}
