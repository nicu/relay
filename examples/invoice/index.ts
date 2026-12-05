// Invoice (docs/plugins.md › Built-in plugins): the Timesheet header's
// buttons, for the whole month of the day, week or month it shows. Make
// invoice bills the hours logged (never drafts) at the hourly rate, filled
// into the invoice's template, its second page the month's worklog, and
// opens it as a PDF (or the HTML page, to check a template); Relay asks for
// its settings first (who issues it, who's billed, the rate) until they're
// set. Export CSV writes the same month's worklog as a CSV (Numbers, Excel:
// whatever opens a CSV here), with no settings.
//
// It reads only through `relay`, so its manifest asks for `read` and to open
// and save files, nothing more. Its settings and its invoice count
// (`relay.data`) are each workspace's (`settingsScope`), so each workspace
// numbers its own invoices, and a client's month made again keeps its
// number.

import { definePlugin } from '../../src/shared/plugins/api';
import { localDay, monthTitle, readMonth } from '../common/month';
import {
  hours,
  invoiceFileName,
  invoiceSeq,
  invoiceSettingsOf,
  makeInvoice,
} from './invoice';
import { buildCsv, duration, fileName, totalsByIssue } from './csv';
import { fillTemplate, lockDown } from './template';
import { OWN_TEMPLATE, templatePreviews, TEMPLATES } from './templates';

const COUNTER = 'counter';

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

/** The date a command runs for: the header's, else the one it's given. */
function dateOf(context: unknown, params: unknown, missing: string) {
  const date = ((context ?? params) as { date?: unknown } | null)?.date;
  if (typeof date !== 'string') throw new Error(missing);
  return date;
}

/** The template picked: one of Relay's, or the user's template.html. */
function templateOf(picked: unknown, own: unknown) {
  if (picked !== OWN_TEMPLATE)
    return TEMPLATES[String(picked)] ?? TEMPLATES.Modern;
  if (typeof own === 'string' && own.trim()) return own;
  throw new Error(
    'There’s no template.html in Invoice’s folder yet: put yours there (its settings › Open folder), or pick one of Relay’s templates.',
  );
}

export default definePlugin({
  // The Template setting's Preview: each of Relay's, with sample data.
  previews: { template: templatePreviews },
  commands: {
    async make({ context, params }, relay) {
      const date = dateOf(
        context,
        params,
        'Invoice needs a date in the month to bill.',
      );
      const [{ days, worklogs }, values, kept] = await Promise.all([
        readMonth(relay, date),
        relay.settings(),
        relay.data.get(COUNTER),
      ]);
      const settings = invoiceSettingsOf(values);
      const month = date.slice(0, 7);
      const { seq, counter } = invoiceSeq(
        month,
        settings.client.name,
        kept,
        settings.nextNumber,
      );
      const invoice = makeInvoice({
        worklogs,
        days,
        settings,
        seq,
        today: localDay(Date.now()),
      });
      if (invoice.totals.hundredths === 0) {
        await relay.toast(`No worklogs in ${monthTitle(date)}`);
        return { hours: 0 };
      }
      const template = templateOf(values.template, values.templateFile);
      const { html, unknown } = fillTemplate(
        template,
        invoice.values,
        invoice.lists,
      );
      const outcome = await relay.files.open({
        name: invoiceFileName(
          invoice.values['invoice.number'],
          settings.format,
        ),
        contents: lockDown(html),
        ...(settings.format === 'PDF' ? { as: 'pdf' as const } : {}),
      });
      if ('cancelled' in outcome) return outcome;
      // Handed out: the month keeps this number from now on.
      if (counter !== kept) await relay.data.set(COUNTER, counter);
      const number = invoice.values['invoice.number'];
      const saved = 'saved' in outcome ? ` · saved to ${outcome.saved}` : '';
      await relay.toast(
        unknown.length
          ? {
              title: `Invoice ${number}`,
              detail: `The template names what the invoice doesn't have: ${unknown.join(', ')}`,
              tone: 'warning',
            }
          : `Invoice ${number} · ${monthTitle(date)} · ${hours(
              invoice.totals.hundredths,
            )}h · ${invoice.values.total} ${settings.currency}${saved}`,
      );
      return {
        ...outcome,
        number,
        hours: invoice.totals.hundredths / 100,
        total: invoice.values.total,
        currency: settings.currency,
      };
    },
    // The month's worklog alone, as a CSV: one row per issue, then the total.
    async export({ context, params }, relay) {
      const date = dateOf(
        context,
        params,
        'Export CSV needs a date in the month to export.',
      );
      const { days, worklogs } = await readMonth(relay, date);
      const totals = totalsByIssue(worklogs, days);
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
