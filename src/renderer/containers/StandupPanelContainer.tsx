import { latestSignalDay } from '../../shared/activity';
import { isoDate } from '../../shared/calendar';
import { standupRailFocus } from '../../shared/standup';
import { useActivityWeeks } from '../data/useActivity';
import { useStandup } from '../data/useStandup';
import { useActivityCursor } from '../hooks/useActivityCursor';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useNow } from '../hooks/useNow';
import { ActivityPanelContainer } from './ActivityPanelContainer';

/**
 * Standup's rail (docs/plans/screen-rework.md › Phase 1): Activity's
 * signals for the selected row, on the day its line is about
 * (`standupRailFocus`); with none selected, the day the standup looks back
 * at. A peek covers it while open.
 */
export function StandupPanelContainer({
  issueKey,
}: {
  issueKey: string | null;
}) {
  const [cursor] = useActivityCursor();
  const { weekStartsOn } = useCalendarPrefs();
  const today = isoDate(new Date(useNow()));
  const standup = useStandup(cursor.day).data;
  const activity = useActivityWeeks(cursor.day, today, weekStartsOn).data;
  const focus = standup
    ? standupRailFocus(standup, issueKey, (key, onOrBefore) =>
        activity ? latestSignalDay(activity, key, onOrBefore) : null,
      )
    : { day: cursor.day, issueKey: null };
  return (
    <ActivityPanelContainer
      bucket={{ lane: 'all', day: focus.day, slot: null }}
      issueKey={focus.issueKey}
    />
  );
}
