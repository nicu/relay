import {
  clockHours,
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

/** The preferences the calendars and time labels follow (`app.preferences`). */
export function useCalendarPrefs(): CalendarPrefs {
  const prefs = useStore('app.preferences');
  const { weekStartsOn, timeFormat, workingHours, workingDays, daysOff } =
    prefs;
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
