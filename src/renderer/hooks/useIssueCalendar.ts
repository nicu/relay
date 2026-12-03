import { useCallback, useMemo, useState } from 'react';
import { commandEntry } from '../view-models/commandEntry';
import { isoDate, type CalendarRange } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import type { IssueDisplay } from '../../shared/issue-display';
import type { ReleaseMark } from '../../shared/release-lanes';
import { weekTitle } from '../../shared/week-view';
import type { IssueViewGroup } from '../view-models/issueRow';
import {
  calendarDayGroups,
  itemsByKey,
  undatedCalendar,
} from '../view-models/issueCalendar';
import { CALENDAR_BY, issueSpan } from '../../shared/issue-calendar';
import { useCalendarPrefs } from './useCalendarPrefs';
import { createLocalStore, useLocalStore } from './localStore';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { usePlatform } from './usePlatform';
import { useCalendarNavigation } from './useWeekNavigation';
import type { WeekCursor } from './useWeekCursor';

const RELEASE_RANGES: readonly CalendarRange[] = ['week', 'month'];

// The day each view's calendar shows, by the view's storage key: one per
// window, like the Timesheet's (useWeekCursor), so coming back to a view
// (Back from a release it opened) finds the month it left. Today at launch.
const dates = createLocalStore<Readonly<Record<string, string>>>({});

/** A view's calendar day, and a way to move it. */
function useCalendarDate(place: string) {
  const all = useLocalStore(dates);
  const [today] = useState(() => isoDate(new Date()));
  const date = all[place] ?? today;
  const setDate = useCallback(
    (next: string) => dates.set({ ...dates.get(), [place]: next }),
    [place],
  );
  return [date, setDate] as const;
}

/**
 * An issue view's Calendar layout (My work, a project's page, an epic's
 * page): the day in view (today when it opens), its range and its events
 * kept in the view's display options (`issues.display`), and the
 * Timesheet's `week.*` commands stepping it while it shows (`enabled`).
 * `issues` are what it draws (drafts and what the filters let through),
 * `groups` the view's rows, for each chip's look and a day on its own.
 */
export function useIssueCalendar({
  place,
  enabled,
  releasesOnly = false,
  display,
  setDisplay,
  issues,
  groups,
  now,
  dayReleases,
}: {
  /** The view's storage key: its day in view is kept under it. */
  place: string;
  enabled: boolean;
  /**
   * A calendar of releases (the Releases page's): no issues, so no day on
   * its own (a week or a month) and no Calendar By.
   */
  releasesOnly?: boolean;
  display: Pick<
    IssueDisplay,
    'calendarRange' | 'calendarEvents' | 'calendarBy'
  >;
  setDisplay: (change: Partial<IssueDisplay>) => void;
  issues: readonly Issue[];
  groups: readonly IssueViewGroup[];
  now: number;
  /** The releases shipping on each day (the Releases page's): a day on its own groups its issues by them. */
  dayReleases?: Readonly<Record<string, readonly ReleaseMark[]>>;
}) {
  const [date, setDate] = useCalendarDate(place);
  const { weekStartsOn } = useCalendarPrefs();
  const { acceleratorFor } = usePlatform();
  const menu = useMenuButton();
  const range =
    releasesOnly && display.calendarRange === 'day'
      ? 'week'
      : display.calendarRange;
  const by = display.calendarBy;
  const cursor: WeekCursor = { range, date };
  const stepper = useCalendarNavigation(
    cursor,
    (next) => {
      if (next.date) setDate(next.date);
      if (releasesOnly && next.range === 'day') return;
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
  useCommandHandler(
    'issues.calendarBy',
    (params) => setDisplay({ calendarBy: params.by }),
    enabled && !releasesOnly,
  );
  const items = useMemo(() => itemsByKey(groups), [groups]);
  const day = enabled && range === 'day';
  const dayGroups = useMemo(
    () =>
      day ? calendarDayGroups(issues, date, now, by, dayReleases?.[date]) : [],
    [day, issues, date, now, by, dayReleases],
  );
  return {
    date,
    /** Moves the day in view (the keyboard's cursor). */
    setDate,
    range,
    /** The ranges it offers: a calendar of releases has no day on its own. */
    ranges: releasesOnly ? RELEASE_RANGES : undefined,
    events: display.calendarEvents,
    /** Which of their dates places the issues. */
    by,
    /** It shows as a grid (a week or a month), not one day's rows. */
    grid: enabled && range !== 'day',
    /** None of its issues has a due date: nothing to place, so it says so. */
    undated: !issues.some((issue) => issueSpan(issue, by)),
    /** Each issue's row, by key: what its chip draws. */
    items,
    /** A day on its own: its issues, as rows of the shared list. */
    dayGroups,
    /** Today ‹ › and Day | Week | Month, as the Timesheet's header has. */
    stepper,
    /** What it says in the grid's place when no issue has its date. */
    undatedMessage: undatedCalendar(by, weekTitle(range, date, weekStartsOn)),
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
          id: 'timesheet.today' | 'timesheet.previous' | 'timesheet.next',
        ) => ({
          label,
          accelerator:
            id === 'timesheet.today' ? acceleratorFor(id) : undefined,
          run: () => void runCommand(id, undefined),
        });
        const show = (
          label: string,
          value: typeof range,
          id:
            | 'timesheet.showDay'
            | 'timesheet.showWeek'
            | 'timesheet.showMonth',
        ) => ({
          label,
          checked: range === value,
          accelerator: acceleratorFor(id),
          run: () => stepper.onRangeChange(value),
        });
        void menu.show([
          step('Today', 'timesheet.today'),
          step(stepper.previousLabel, 'timesheet.previous'),
          step(stepper.nextLabel, 'timesheet.next'),
          { separator: true },
          ...(releasesOnly ? [] : [show('Day', 'day', 'timesheet.showDay')]),
          show('Week', 'week', 'timesheet.showWeek'),
          show('Month', 'month', 'timesheet.showMonth'),
          { separator: true },
          ...(releasesOnly
            ? []
            : [
                {
                  label: 'Calendar by',
                  meta: CALENDAR_BY.find((one) => one.value === by)?.label,
                  submenu: () =>
                    CALENDAR_BY.map(({ value, label }) => ({
                      label,
                      checked: by === value,
                      run: () =>
                        void runCommand('issues.calendarBy', { by: value }),
                    })),
                  run: () => {},
                },
              ]),
          commandEntry(
            'issues.toggleCalendarEvents',
            () => void runCommand('issues.toggleCalendarEvents', undefined),
            { checked: display.calendarEvents },
          ),
        ]);
      },
    },
  };
}
