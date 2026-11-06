import { useMemo, useState } from 'react';
import { isoDate } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import type { IssueDisplay } from '../../shared/issue-display';
import { weekTitle } from '../../shared/week-view';
import type { IssueViewGroup } from '../view-models/issueRow';
import { calendarDayGroups, itemsByKey } from '../view-models/issueCalendar';
import { useCalendarPrefs } from './useCalendarPrefs';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { usePlatform } from './usePlatform';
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
  const { acceleratorFor } = usePlatform();
  const menu = useMenuButton();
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
    /** None of its issues has a due date: nothing to place, so it says so. */
    undated: !issues.some((issue) => issue.dueDate),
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
    /**
     * The header's period button (`November 2026`): its menu steps it and
     * picks the range, each row a `week.*` command with its keys.
     */
    controls: {
      title: weekTitle(range, date, weekStartsOn),
      open: menu.open,
      buttonRef: menu.buttonRef,
      onToggle: () => {
        // Previous and Next show no keys: here ⌥← ⌥→ move a due date.
        const step = (
          label: string,
          id: 'week.today' | 'week.previous' | 'week.next',
        ) => ({
          label,
          accelerator: id === 'week.today' ? acceleratorFor(id) : undefined,
          run: () => void runCommand(id, undefined),
        });
        const show = (
          label: string,
          value: typeof range,
          id: 'week.showDay' | 'week.showWeek' | 'week.showMonth',
        ) => ({
          label,
          checked: range === value,
          accelerator: acceleratorFor(id),
          run: () => stepper.onRangeChange(value),
        });
        void menu.show([
          step('Today', 'week.today'),
          step(stepper.previousLabel, 'week.previous'),
          step(stepper.nextLabel, 'week.next'),
          { separator: true },
          show('Day', 'day', 'week.showDay'),
          show('Week', 'week', 'week.showWeek'),
          show('Month', 'month', 'week.showMonth'),
        ]);
      },
    },
  };
}
