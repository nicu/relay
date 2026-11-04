import type { ReactNode } from 'react';
import { issueTypeKind } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand } from '../hooks/useCommands';
import { useAskAssistant } from '../hooks/useAskAssistant';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useRailFieldEditor } from '../hooks/useRailFieldEditor';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { PanelToolbarPresenter } from '../presenters/PanelToolbarPresenter';
import { HeaderBar, Loader } from '../primitives';
import { issueFieldViews } from '../view-models/issueRail';
import { EpicRail } from './EpicRailContainer';
import { IssueRailSectionsContainer } from './IssueRailSectionsContainer';

export { EpicRailContainer } from './EpicRailContainer';

/**
 * The issue page's right panel: Details, Development (from Jira's dev tool
 * integration), Links (Jira's, yours, and those in the text) and Related.
 * An epic's: Releases (its issues' fix versions), Details, Development and
 * Links. `sideSwitch` (the side panel's switch) heads it, then its toolbar
 * row with ✦ Ask the Assistant while a model is set up.
 * An epic's page shows its rail in `EpicPanelContainer` instead.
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
  const assistant = useAskAssistant(issueKey);
  const phase = useLoaderVisible(
    !data && (details.status === 'loading' || details.refreshing),
  );
  // Under the switch's header and ✦'s toolbar row, when it has them.
  const framed = (body: ReactNode) =>
    sideSwitch || assistant ? (
      <DetailPanelLayout
        bare
        header={
          <>
            {sideSwitch && <HeaderBar dense tabs={sideSwitch} />}
            {assistant && <PanelToolbarPresenter assistant={assistant} />}
          </>
        }
        body={body}
      />
    ) : (
      body
    );
  if (!data || phase !== 'content') {
    return framed(
      phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null,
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
      })}
      related
    />,
  );
}
