// Export CSV (docs/plugins.md › The example): the Timesheet header's button
// exports the day, week or month it shows as one row per issue and the
// total, then opens it (Numbers, Excel: whatever opens a CSV here).
//
// It reads only through `relay`, so its manifest asks for `read` and to open
// and save files, nothing more.

import { definePlugin } from '../../shared/plugins/api';
import { buildCsv, duration, fileName, mondaysOf, totalsByIssue } from './csv';

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

export default definePlugin({
  commands: {
    async export({ context, params }, relay) {
      // From the header: the view's own days. From elsewhere: the days given.
      const view = context ?? (params as typeof context);
      if (!view || !Array.isArray(view.days) || view.days.length === 0)
        throw new Error('Export CSV needs the days to export.');
      const weeks = await Promise.all(
        mondaysOf(view.days).map((week) => relay.query('worklogs', { week })),
      );
      const totals = totalsByIssue(weeks.flat(), view.days);
      const outcome = await relay.files.open({
        name: fileName(view.range, view.days),
        contents: buildCsv(totals),
      });
      if ('cancelled' in outcome) return outcome;
      const saved = 'saved' in outcome ? ` · saved to ${outcome.saved}` : '';
      await relay.toast(
        totals.length === 0
          ? `No worklogs in this view${saved}`
          : `Exported ${plural(totals.length, 'issue')} · ${duration(
              totals.reduce((sum, total) => sum + total.seconds, 0),
            )}${saved}`,
      );
      return { ...outcome, issues: totals.length };
    },
  },
});
