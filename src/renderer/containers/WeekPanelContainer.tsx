import { useIssueCursor, WEEK_CURSOR_VIEW } from '../hooks/useIssueCursor';
import { Icon } from '../primitives';
import { useSelectedDraft } from '../hooks/useSelectedDraft';
import { PagePanelContainer } from './PagePanelContainer';
import { TimesheetDraftContainer } from './TimesheetDraftContainer';
import { WeekSummaryContainer } from './WeekSummaryContainer';

/**
 * The Timesheet's right panel: `Week` (time logged in view, by epic) and,
 * while one worklog or draft is selected, its issue; a selected draft says
 * what it proposes and why over the issue.
 */
export function WeekPanelContainer() {
  const [cursor] = useIssueCursor();
  const [draft] = useSelectedDraft();
  const selected = cursor.view === WEEK_CURSOR_VIEW ? cursor.key : null;
  return (
    <PagePanelContainer
      page={{
        label: 'Timesheet',
        lead: <Icon name="calendar" size="sm" />,
        body: <WeekSummaryContainer />,
        padded: true,
      }}
      selected={selected}
      selectedReason={draft && <TimesheetDraftContainer draft={draft} />}
    />
  );
}
