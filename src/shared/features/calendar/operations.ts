// Calendar feed (docs/settings.md › Days off): out-of-office days.

import { z } from 'zod';
import { command, noInput } from '../../operations';

/** A day (YYYY-MM-DD). */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const CALENDAR_COMMANDS = {
  /** Stores (or with null, clears) the feed's URL in the keychain, then reads it. */
  'calendar.setFeedUrl': command({
    host: 'main',
    title: 'Set calendar feed',
    input: z.object({
      // Anything but a string clears it, as before.
      url: z.string().nullable().catch(null),
    }),
  }),
  /**
   * Marks days as off (preference `daysOff`, as Settings › General › Region
   * lists them): `start` to `end`, both counted; today without them. From a
   * window, an undo step. Days the calendar feed takes out are its own.
   */
  'calendar.addDaysOff': command({
    effect: 'local',
    host: 'main',
    title: 'Mark as day off',
    palette: {
      section: 'calendar',
      keywords: 'day off holiday vacation leave pto out of office timesheet',
    },
    input: z.object({ start: day.optional(), end: day.optional() }).optional(),
  }),
  /**
   * Takes days out of the days off: `start` to `end`, both counted, a range
   * around them keeping the rest; today without them. From a window, an
   * undo step.
   */
  'calendar.removeDaysOff': command({
    effect: 'local',
    host: 'main',
    title: 'Not a day off',
    palette: {
      section: 'calendar',
      keywords: 'day off working day back remove holiday timesheet',
    },
    input: z.object({ start: day.optional(), end: day.optional() }).optional(),
  }),
  /** Reads the calendar feed again now. */
  'calendar.refreshFeed': command({
    host: 'main',
    title: 'Refresh calendar feed',
    palette: {
      section: 'calendar',
      keywords: 'ics ical out of office days off holiday vacation',
    },
    input: noInput,
  }),
};
