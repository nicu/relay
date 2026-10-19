import { useIssueCursor, WEEK_CURSOR_VIEW } from '../hooks/useIssueCursor';
import { Icon } from '../primitives';
import { PagePanelContainer } from './PagePanelContainer';
import { WeekSummaryContainer } from './WeekSummaryContainer';

/**
 * The Week page's right panel: `Week` (time logged in view, by epic) and,
 * while one worklog is selected, its issue.
 */
export function WeekPanelContainer() {
  const [cursor] = useIssueCursor();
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
    />
  );
}
