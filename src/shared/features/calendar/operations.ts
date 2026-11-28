// Calendar feed (docs/settings.md › Days off): out-of-office days.

import { z } from 'zod';
import { command, noInput } from '../../operations';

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
