// Export CSV (docs/plugins.md › Built-in plugins): the Timesheet header's
// button exports the whole month of the day, week or month it shows, as one
// row per issue and the total, then opens it (Numbers, Excel: whatever opens
// a CSV here).
//
// It reads only through `relay`, so its manifest asks for `read` and to open
// and save files, nothing more.

import { definePlugin } from '../../shared/plugins/api';
import {
  buildCsv,
  duration,
  fileName,
  mondaysOf,
  monthDays,
  monthTitle,
  totalsByIssue,
} from './csv';

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

export default definePlugin({
  commands: {
    async export({ context, params }, relay) {
      // From the header: the date it shows. From elsewhere: the date given.
      const date = ((context ?? params) as { date?: unknown } | undefined)
        ?.date;
      if (typeof date !== 'string')
        throw new Error('Export CSV needs a date in the month to export.');
      const days = monthDays(date);
      const weeks = await Promise.all(
        mondaysOf(days).map((week) => relay.query('worklogs', { week })),
      );
      const totals = totalsByIssue(weeks.flat(), days);
      const outcome = await relay.files.open({
        name: fileName(date),
        contents: buildCsv(totals),
      });
      if ('cancelled' in outcome) return outcome;
      const saved = 'saved' in outcome ? ` · saved to ${outcome.saved}` : '';
      await relay.toast(
        totals.length === 0
          ? `No worklogs in ${monthTitle(date)}${saved}`
          : `Exported ${monthTitle(date)} · ${plural(totals.length, 'issue')} · ${duration(
              totals.reduce((sum, total) => sum + total.seconds, 0),
            )}${saved}`,
      );
      return { ...outcome, issues: totals.length };
    },
  },
});
