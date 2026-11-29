// The user's working time (Settings › Schedule): the week, working days and
// hours, the break and days off. shared/calendar.ts reads them.

import { normalizeDaysOff, WORK_WEEK, type DayOff } from '../../calendar';
import {
  days,
  oneOf,
  preference,
  range,
  type TimeRange,
} from '../../preferences';

export const CALENDAR_PREFERENCES = {
  /** 0 = Sunday … 6 = Saturday. */
  weekStartsOn: preference<number>({
    default: 1,
    scope: 'app',
    read: (value, { fallback }) =>
      oneOf(value, [0, 1, 2, 3, 4, 5, 6], fallback),
  }),
  timeFormat: preference<'24h' | '12h'>({
    default: '24h',
    scope: 'app',
    read: (value, { fallback }) => oneOf(value, ['24h', '12h'], fallback),
  }),
  workingHours: preference<TimeRange>({
    default: { start: '09:00', end: '18:00' },
    scope: 'account',
    read: (value, { fallback }) => range(value, fallback),
  }),
  /** The unpaid break inside Working hours, in minutes: a day's hours are the range less it. */
  breakMinutes: preference<0 | 30 | 45 | 60 | 90>({
    default: 60,
    scope: 'account',
    read: (value, { fallback }) =>
      oneOf(value, [0, 30, 45, 60, 90] as const, fallback),
  }),
  /** Weekdays worked (0 = Sunday … 6 = Saturday); shared/calendar.ts reads them. */
  workingDays: preference<number[]>({
    default: WORK_WEEK,
    scope: 'account',
    // Nobody works no days: an empty list is the default.
    read: (value, { fallback }) =>
      days(value, []).length ? days(value, []) : fallback,
  }),
  /** Holidays and leave: single days or inclusive ranges of ISO dates. */
  daysOff: preference<DayOff[]>({
    default: [],
    scope: 'account',
    read: (value) => normalizeDaysOff(value),
  }),
};
