import { useMemo } from 'react';
import {
  clockHours,
  withFeedDaysOff,
  workingHoursPerDay,
  type WorkCalendar,
} from '../../shared/calendar';
import type { TimeFormat } from '../../shared/format';
import { useStore } from './useStore';

export interface CalendarPrefs extends WorkCalendar {
  /** 0 = Sunday … 6 = Saturday. */
  weekStartsOn: number;
  timeFormat: TimeFormat;
  /** The work day, `HH:MM`. */
  workStart: string;
  workEnd: string;
  /** The work day in hours from midnight (`09:30` → 9.5). */
  workFrom: number;
  workTo: number;
  /** Hours in a working day: working hours less the break (`workingHoursPerDay`). */
  dayHours: number;
}

/**
 * The preferences the calendars and time labels follow (`app.preferences`),
 * the calendar feed's out-of-office days among the days off.
 */
export function useCalendarPrefs(): CalendarPrefs {
  const prefs = useStore('app.preferences');
  const feed = useStore('calendar.feed');
  const { weekStartsOn, timeFormat, workingHours, workingDays } = prefs;
  // One array while neither changes, for the memos that read it.
  const daysOff = useMemo(
    () => withFeedDaysOff(prefs, feed.daysOff).daysOff,
    [prefs, feed.daysOff],
  );
  const workFrom = clockHours(workingHours.start);
  const workTo = clockHours(workingHours.end);
  return {
    weekStartsOn,
    workingDays,
    daysOff,
    timeFormat,
    workStart: workingHours.start,
    workEnd: workingHours.end,
    workFrom,
    // A night shift or a typo never collapses the grid to nothing.
    workTo: workTo > workFrom ? workTo : Math.min(24, workFrom + 1),
    dayHours: workingHoursPerDay(prefs),
  };
}
