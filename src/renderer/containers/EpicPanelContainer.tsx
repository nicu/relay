import { useState } from 'react';
import { epicTone, statusKind } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { InboxDetailHeaderPresenter } from '../presenters/InboxDetailHeaderPresenter';
import {
  EpicPanelSwitchPresenter,
  type EpicPanelView,
} from '../presenters/EpicPanelSwitchPresenter';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { IssueRailContainer } from './IssueRailContainer';

/**
 * An epic page's right panel while an issue is selected in its list or
 * board: `Epic | KEY` in the header switches between the epic's own
 * sections (`IssueRailContainer`) and the selected issue, as My work's
 * panel shows it (`IssueInspectorContainer`). A new selection shows the
 * issue.
 */
export function EpicPanelContainer({
  epicKey,
  issueKey,
}: {
  epicKey: string;
  issueKey: string;
}) {
  const [view, setView] = useState<{ key: string; view: EpicPanelView }>({
    key: issueKey,
    view: 'issue',
  });
  const shown = view.key === issueKey ? view.view : 'issue';
  useCommandHandler('epic.showEpicPanel', () =>
    setView({ key: issueKey, view: 'epic' }),
  );
  useCommandHandler('epic.showIssuePanel', () =>
    setView({ key: issueKey, view: 'issue' }),
  );
  const issue = useIssueDetails(issueKey).data?.issue;

  const lead = (
    <EpicPanelSwitchPresenter
      epicTone={epicTone(epicKey)}
      issueKey={issueKey}
      status={issue ? statusKind(issue.status) : undefined}
      value={shown}
      onChange={(next) =>
        void runCommand(
          next === 'epic' ? 'epic.showEpicPanel' : 'epic.showIssuePanel',
          undefined,
        )
      }
    />
  );

  if (shown === 'issue') {
    return <IssueInspectorContainer issueKey={issueKey} lead={lead} />;
  }
  return (
    <IssueRailContainer
      issueKey={epicKey}
      header={<InboxDetailHeaderPresenter issueKey={epicKey} lead={lead} />}
    />
  );
}
