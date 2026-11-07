import { standupPlaces } from '../../shared/standup';
import { useStandup } from '../data/useStandup';
import { useActivityCursor } from '../hooks/useActivityCursor';
import { IssueInspectorContainer } from './IssueInspectorContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';
import { StandupReasonContainer } from './StandupReasonContainer';

/**
 * The Standup view's right panel, as My work's: the issue picked in its
 * list (nothing until one is), under the reason bar a timesheet draft has
 * (`Worked on: 2 commits, 7 status moves · 4h 30m`, Signals).
 */
export function StandupPanelContainer({
  issueKey,
}: {
  issueKey: string | null;
}) {
  const [cursor] = useActivityCursor();
  const standup = useStandup(cursor.day).data;
  const place =
    issueKey && standup ? standupPlaces(standup).get(issueKey) : undefined;
  return (
    <SidePanelSwitchContainer
      firstLabel="Issue"
      reset={issueKey}
      details={(sideSwitch) => (
        <IssueInspectorContainer
          issueKey={issueKey}
          sideSwitch={sideSwitch}
          reason={place && <StandupReasonContainer line={place.line} />}
        />
      )}
    />
  );
}
