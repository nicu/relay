import { useState } from 'react';
import { isoDate } from '../../shared/calendar';
import type { IssueDisplay } from '../../shared/issue-display';
import { weekTitle } from '../../shared/week-view';
import { useCalendarPrefs } from './useCalendarPrefs';
import { useCommandHandler } from './useCommands';
import { useCalendarNavigation } from './useWeekNavigation';
import type { WeekCursor } from './useWeekCursor';

/**
 * An issue view's Calendar layout: the day in view (today when it opens),
 * its range and its events kept in the view's display options
 * (`issues.display`), and the Timesheet's `week.*` commands stepping it
 * while it shows (`enabled`).
 */
export function useIssueCalendar({
  enabled,
  display,
  setDisplay,
}: {
  enabled: boolean;
  display: Pick<IssueDisplay, 'calendarRange' | 'calendarEvents'>;
  setDisplay: (change: Partial<IssueDisplay>) => void;
}) {
  const [date, setDate] = useState(() => isoDate(new Date()));
  const { weekStartsOn } = useCalendarPrefs();
  const range = display.calendarRange;
  const cursor: WeekCursor = { range, date };
  const stepper = useCalendarNavigation(
    cursor,
    (next) => {
      if (next.date) setDate(next.date);
      if (next.range && next.range !== range)
        setDisplay({ calendarRange: next.range });
    },
    enabled,
  );
  useCommandHandler(
    'issues.toggleCalendarEvents',
    () => setDisplay({ calendarEvents: !display.calendarEvents }),
    enabled,
  );
  return {
    date,
    /** Moves the day in view (the keyboard's cursor). */
    setDate,
    range,
    events: display.calendarEvents,
    /** The header's stepper, period and range. */
    controls: {
      ...stepper,
      title: weekTitle(range, date, weekStartsOn),
      range,
    },
  };
}
