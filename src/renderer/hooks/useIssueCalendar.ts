import { useMemo, useState } from 'react';
import { isoDate } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import type { IssueDisplay } from '../../shared/issue-display';
import { weekTitle } from '../../shared/week-view';
import type { IssueViewGroup } from '../view-models/issueRow';
import { calendarDayGroups, itemsByKey } from '../view-models/issueCalendar';
import { useCalendarPrefs } from './useCalendarPrefs';
import { useCommandHandler } from './useCommands';
import { useListHints, type KeyHint } from './useListHints';
import { useCalendarNavigation } from './useWeekNavigation';
import type { WeekCursor } from './useWeekCursor';

/**
 * An issue view's Calendar layout (My work, a project's page, an epic's
 * page): the day in view (today when it opens), its range and its events
 * kept in the view's display options (`issues.display`), and the
 * Timesheet's `week.*` commands stepping it while it shows (`enabled`).
 * `issues` are what it draws (drafts and what the filters let through),
 * `groups` the view's rows, for each chip's look and a day on its own.
 */
export function useIssueCalendar({
  enabled,
  display,
  setDisplay,
  issues,
  groups,
  listHints,
  now,
}: {
  enabled: boolean;
  display: Pick<IssueDisplay, 'calendarRange' | 'calendarEvents'>;
  setDisplay: (change: Partial<IssueDisplay>) => void;
  issues: readonly Issue[];
  groups: readonly IssueViewGroup[];
  /** The list's key strip (`useIssueListKeys`), which the grid's extends. */
  listHints: KeyHint[];
  now: number;
}) {
  const [date, setDate] = useState(() => isoDate(new Date()));
  const { weekStartsOn } = useCalendarPrefs();
  const { hint } = useListHints();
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
  const items = useMemo(() => itemsByKey(groups), [groups]);
  const day = enabled && range === 'day';
  const dayGroups = useMemo(
    () => (day ? calendarDayGroups(issues, date, now) : []),
    [day, issues, date, now],
  );
  return {
    date,
    /** Moves the day in view (the keyboard's cursor). */
    setDate,
    range,
    events: display.calendarEvents,
    /** It shows as a grid (a week or a month), not one day's rows. */
    grid: enabled && range !== 'day',
    /** Each issue's row, by key: what its chip draws. */
    items,
    /** A day on its own: its issues, as rows of the shared list. */
    dayGroups,
    /** The grid's key strip: the list's, the day keys for its move. */
    hints: [
      { keys: ['←', '→', '↑', '↓'], label: 'Day' },
      ...listHints.filter((one) => one.label !== 'Move'),
      ...hint('issue.dueDateEarlier', 'Due earlier'),
      ...hint('issue.dueDateLater', 'Due later'),
    ],
    /** The header's stepper, period and range. */
    controls: {
      ...stepper,
      title: weekTitle(range, date, weekStartsOn),
      range,
    },
  };
}
