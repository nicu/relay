import { useIssueCursor, WEEK_CURSOR_VIEW } from '../hooks/useIssueCursor';
import { Icon } from '../primitives';
import { useSelectedDraft } from '../hooks/useSelectedDraft';
import { PagePanelContainer } from './PagePanelContainer';
import { TimesheetDraftContainer } from './TimesheetDraftContainer';
import { WeekSummaryContainer } from './WeekSummaryContainer';

/**
 * The Timesheet's right panel: `Week` (time logged in view, by epic) and,
 * while one worklog or draft is selected, its issue; a selected draft says
 * what it proposes and why over the issue (in a pane of its own when it
 * has no issue yet).
 */
export function WeekPanelContainer() {
  const [cursor] = useIssueCursor();
  const [draft] = useSelectedDraft();
  const selected = cursor.view === WEEK_CURSOR_VIEW ? cursor.key : null;
  const row = draft && <TimesheetDraftContainer draft={draft} />;
  return (
    <PagePanelContainer
      page={{
        label: 'Timesheet',
        lead: <Icon name="calendar" size="sm" />,
        body: <WeekSummaryContainer />,
        padded: true,
      }}
      selected={selected}
      selectedReason={draft?.issueKey ? row : undefined}
      // A draft with no issue yet: its own pane.
      selectedPane={
        draft && !draft.issueKey
          ? {
              id: draft.id,
              label: 'Unassigned draft',
              lead: <Icon name="clock" size="sm" />,
              body: row,
            }
          : undefined
      }
    />
  );
}
