// The invoice itself: plain functions of the worklogs, the month and the
// settings, no `relay`. One line, as a contractor bills a month: the hours
// logged, the hourly rate, their value, the VAT and the total; then the
// month's worklog, each issue's hours, adding up to the line's. Money is
// counted in cents and hours in hundredths, so nothing drifts.

import { localDay, monthTitle } from '../common/month';
import { totalsByIssue, type CsvWorklog, type IssueTotal } from './csv';

/** What the invoice needs of a worklog (the `worklogs` query's rows have more). */
export type InvoiceWorklog = CsvWorklog;

export interface InvoiceParty {
  name: string;
  address: string;
  /** VAT or tax id (RO12345678). */
  vatId: string;
  /** Trade register number (J40/1234/2020). */
  registrationNo: string;
  email: string;
}

export interface InvoiceIssuer extends InvoiceParty {
  bank: string;
  iban: string;
  swift: string;
}

export type InvoiceDateFormat = 'YYYY-MM-DD' | 'DD.MM.YYYY' | 'MM/DD/YYYY';

export interface InvoiceSettings {
  issuer: InvoiceIssuer;
  client: InvoiceParty;
  /** `INV-{YYYY}-{seq:3}`: `{YYYY}`, `{MM}` of the invoiced month, `{seq}`, `{seq:N}` padded to N digits. */
  numberPattern: string;
  /** The number `{seq}` takes on the next invoice. */
  nextNumber: number;
  /** ISO code or symbol, shown as given (USD, EUR, RON). */
  currency: string;
  /** Per hour, in the currency. */
  rate: number;
  /** The line's text. */
  description: string;
  /** The line's unit (hours, ore). */
  unit: string;
  /** Percent (19); 0 with `vatNote` for reverse charge. */
  vatRate: number;
  /** What the VAT column says when there's no VAT (Reverse charge, Art. 331(2)(c)). */
  vatNote: string;
  /** Days from the issue date to the due date. */
  dueDays: number;
  dateFormat: InvoiceDateFormat;
  notes: string;
  paymentTerms: string;
  /** What's made: a PDF, or the HTML page (to check a template as it's edited). */
  format: InvoiceFormat;
}

export type InvoiceFormat = 'PDF' | 'HTML';

const party = (): InvoiceParty => ({
  name: '',
  address: '',
  vatId: '',
  registrationNo: '',
  email: '',
});

/** Settings before any setup: empty parties, nothing billed per hour. */
export const DEFAULT_SETTINGS: InvoiceSettings = {
  issuer: { ...party(), bank: '', iban: '', swift: '' },
  client: party(),
  numberPattern: 'INV-{YYYY}-{seq:3}',
  nextNumber: 1,
  currency: 'USD',
  rate: 0,
  description: 'Services per contract',
  unit: 'hours',
  vatRate: 0,
  vatNote: '',
  dueDays: 30,
  dateFormat: 'YYYY-MM-DD',
  notes: '',
  paymentTerms: '',
  format: 'PDF',
};

/** The worklogs' time on these days, in hundredths of an hour (to the nearest). */
export function hundredthsOn(
  worklogs: readonly InvoiceWorklog[],
  days: readonly string[],
) {
  const shown = new Set(days);
  const seconds = worklogs
    .filter((worklog) => shown.has(localDay(worklog.startedAt)))
    .reduce((sum, worklog) => sum + worklog.seconds, 0);
  return Math.round(seconds / 36);
}

/**
 * Each issue's hours in hundredths, adding up to `total` exactly: each
 * rounded down, then the hundredths left go to the largest remainders.
 */
export function issueHundredths(
  totals: readonly IssueTotal[],
  total: number,
): number[] {
  const exact = totals.map((one) => one.seconds / 36);
  const shares = exact.map(Math.floor);
  let left = total - shares.reduce((sum, one) => sum + one, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, rest: value - shares[index] }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of byRemainder) {
    if (left <= 0) break;
    shares[index] += 1;
    left -= 1;
  }
  return shares;
}

/** A price as cents, to the nearest. */
export const cents = (amount: number) => Math.round(amount * 100);

export interface InvoiceTotals {
  /** Hours, in hundredths. */
  hundredths: number;
  rateCents: number;
  valueCents: number;
  vatCents: number;
  totalCents: number;
}

/** The line's value, its VAT and the total, each rounded to the cent. */
export function invoiceTotals(
  hundredths: number,
  rate: number,
  vatRate: number,
): InvoiceTotals {
  const rateCents = cents(rate);
  const valueCents = Math.round((hundredths * rateCents) / 100);
  const vatCents = Math.round((valueCents * vatRate) / 100);
  return {
    hundredths,
    rateCents,
    valueCents,
    vatCents,
    totalCents: valueCents + vatCents,
  };
}

/** `6240.00`: two decimals, no grouping. */
export function money(amountCents: number) {
  const sign = amountCents < 0 ? '-' : '';
  const whole = Math.abs(amountCents);
  return `${sign}${Math.floor(whole / 100)}.${String(whole % 100).padStart(2, '0')}`;
}

/** `120`, `120.5`, `120.25`: hours with no trailing zeros. */
export function hours(hundredths: number) {
  return String(hundredths / 100);
}

/** `INV-2026-007` from `INV-{YYYY}-{seq:3}`, the month's day and the sequence. */
export function invoiceNumber(pattern: string, date: string, seq: number) {
  const [year, month] = date.split('-');
  return pattern.replace(
    /\{(YYYY|MM|seq)(?::(\d+))?\}/g,
    (_, token: string, width?: string) =>
      token === 'YYYY'
        ? year
        : token === 'MM'
          ? month
          : String(seq).padStart(Number(width ?? 0), '0'),
  );
}

/** A day (YYYY-MM-DD) `count` days after another. */
export function addDays(day: string, count: number) {
  const [year, month, date] = day.split('-').map(Number);
  return localDay(new Date(year, month - 1, date + count).getTime());
}

/** A day (YYYY-MM-DD) as the settings write it. */
export function formatDay(day: string, format: InvoiceDateFormat) {
  const [year, month, date] = day.split('-');
  if (format === 'DD.MM.YYYY') return `${date}.${month}.${year}`;
  if (format === 'MM/DD/YYYY') return `${month}/${date}/${year}`;
  return day;
}

/** Every value a template may use, by name, with what it holds. */
export const PLACEHOLDERS = {
  'issuer.name': 'Your name or company',
  'issuer.address': 'Your address',
  'issuer.vatId': 'Your VAT or tax id',
  'issuer.registrationNo': 'Your trade register number',
  'issuer.email': 'Your email',
  'issuer.bank': 'Your bank',
  'issuer.iban': 'Your IBAN',
  'issuer.swift': 'Your bank’s SWIFT / BIC',
  'client.name': 'Who you bill',
  'client.address': 'Their address',
  'client.vatId': 'Their VAT or tax id',
  'client.registrationNo': 'Their trade register number',
  'client.email': 'Their email',
  'invoice.number': 'The invoice number (INV-2026-007)',
  'invoice.issueDate': 'The day it’s issued',
  'invoice.dueDate': 'The day it’s due',
  'invoice.month': 'The month billed (November 2026)',
  'invoice.currency': 'The currency (USD)',
  'line.description': 'The line’s text',
  'line.unit': 'The line’s unit (hours)',
  'line.quantity': 'The hours logged in the month (120.5)',
  'line.unitPrice': 'The hourly rate (30.00)',
  'line.value': 'Hours × rate (3615.00)',
  'line.vat': 'The line’s VAT, or the VAT note when there’s none',
  'vat.rate': 'The VAT rate (19%)',
  'vat.note': 'The VAT note (Reverse charge…)',
  subtotal: 'The value before VAT',
  vatTotal: 'The VAT',
  total: 'What’s to pay',
  notes: 'Your notes',
  paymentTerms: 'Your payment terms',
} as const;

export type Placeholder = keyof typeof PLACEHOLDERS;

/**
 * The worklog's rows: `{{#worklog}}…{{/worklog}}` repeats once per issue,
 * the most hours first, with these names.
 */
export const WORKLOG_PLACEHOLDERS = {
  '#worklog':
    'The month’s worklog: what’s up to {{/worklog}} repeats once per issue, the most hours first',
  'worklog.key': 'The issue’s key (NW-118)',
  'worklog.summary': 'The issue’s summary',
  'worklog.hours': 'Its hours in the month (12.5); together, the line’s',
} as const;

export type WorklogRow = Record<
  Exclude<keyof typeof WORKLOG_PLACEHOLDERS, '#worklog'>,
  string
>;

export interface InvoiceInput {
  worklogs: readonly InvoiceWorklog[];
  /** Every day of the month billed. */
  days: readonly string[];
  settings: InvoiceSettings;
  /** The number `{seq}` takes. */
  seq: number;
  /** The issue date, YYYY-MM-DD. */
  today: string;
}

export interface Invoice {
  totals: InvoiceTotals;
  values: Record<Placeholder, string>;
  /** The worklog's rows, by issue. */
  lists: { worklog: WorklogRow[] };
}

/** The month's invoice: its sums and every placeholder's text. */
export function makeInvoice({
  worklogs,
  days,
  settings,
  seq,
  today,
}: InvoiceInput): Invoice {
  const month = days[0];
  const totals = invoiceTotals(
    hundredthsOn(worklogs, days),
    settings.rate,
    settings.vatRate,
  );
  const date = (day: string) => formatDay(day, settings.dateFormat);
  const { issuer, client } = settings;
  const issues = totalsByIssue(worklogs, days);
  const shares = issueHundredths(issues, totals.hundredths);
  const worklog = issues.map((issue, index) => ({
    'worklog.key': issue.key,
    'worklog.summary': issue.summary.trim() || 'Unknown issue',
    'worklog.hours': hours(shares[index]),
  }));
  const noVat = settings.vatRate === 0 && settings.vatNote.trim() !== '';
  return {
    totals,
    values: {
      'issuer.name': issuer.name,
      'issuer.address': issuer.address,
      'issuer.vatId': issuer.vatId,
      'issuer.registrationNo': issuer.registrationNo,
      'issuer.email': issuer.email,
      'issuer.bank': issuer.bank,
      'issuer.iban': issuer.iban,
      'issuer.swift': issuer.swift,
      'client.name': client.name,
      'client.address': client.address,
      'client.vatId': client.vatId,
      'client.registrationNo': client.registrationNo,
      'client.email': client.email,
      'invoice.number': invoiceNumber(settings.numberPattern, month, seq),
      'invoice.issueDate': date(today),
      'invoice.dueDate': date(addDays(today, settings.dueDays)),
      'invoice.month': monthTitle(month),
      'invoice.currency': settings.currency,
      'line.description': settings.description,
      'line.unit': settings.unit,
      'line.quantity': hours(totals.hundredths),
      'line.unitPrice': money(totals.rateCents),
      'line.value': money(totals.valueCents),
      'line.vat': noVat ? settings.vatNote : money(totals.vatCents),
      'vat.rate': `${settings.vatRate}%`,
      'vat.note': settings.vatNote,
      subtotal: money(totals.valueCents),
      vatTotal: money(totals.vatCents),
      total: money(totals.totalCents),
      notes: settings.notes,
      paymentTerms: settings.paymentTerms,
    },
    lists: { worklog },
  };
}

/** The settings as `relay.settings()` hands them: flat, by the manifest's keys. */
export type InvoiceSettingValues = Readonly<Record<string, string | number>>;

const DATE_FORMATS: InvoiceDateFormat[] = [
  'YYYY-MM-DD',
  'DD.MM.YYYY',
  'MM/DD/YYYY',
];

/** The invoice's settings from the dialog's values, a default where one is missing. */
export function invoiceSettingsOf(
  values: InvoiceSettingValues,
): InvoiceSettings {
  const text = (key: string, fallback: string) =>
    typeof values[key] === 'string' ? (values[key] as string) : fallback;
  const number = (key: string, fallback: number) =>
    typeof values[key] === 'number' && Number.isFinite(values[key])
      ? (values[key] as number)
      : fallback;
  const party = (who: 'issuer' | 'client', base: InvoiceParty) => ({
    name: text(`${who}.name`, base.name),
    address: text(`${who}.address`, base.address),
    vatId: text(`${who}.vatId`, base.vatId),
    registrationNo: text(`${who}.registrationNo`, base.registrationNo),
    email: text(`${who}.email`, base.email),
  });
  const d = DEFAULT_SETTINGS;
  const format = text('dateFormat', d.dateFormat);
  return {
    issuer: {
      ...party('issuer', d.issuer),
      bank: text('issuer.bank', d.issuer.bank),
      iban: text('issuer.iban', d.issuer.iban),
      swift: text('issuer.swift', d.issuer.swift),
    },
    client: party('client', d.client),
    numberPattern: text('numberPattern', d.numberPattern) || d.numberPattern,
    nextNumber: Math.max(1, Math.floor(number('nextNumber', d.nextNumber))),
    currency: text('currency', d.currency),
    rate: number('rate', d.rate),
    description: text('description', d.description),
    unit: text('unit', d.unit),
    vatRate: number('vatRate', d.vatRate),
    vatNote: text('vatNote', d.vatNote),
    dueDays: Math.max(0, Math.floor(number('dueDays', d.dueDays))),
    dateFormat: DATE_FORMATS.includes(format as InvoiceDateFormat)
      ? (format as InvoiceDateFormat)
      : d.dateFormat,
    notes: text('notes', d.notes),
    paymentTerms: text('paymentTerms', d.paymentTerms),
    format: text('format', d.format) === 'HTML' ? 'HTML' : 'PDF',
  };
}

/**
 * The invoice numbers handed out, kept by the plugin (`relay.data`): each
 * month's, and the last.
 */
export interface InvoiceCounter {
  /** Each invoice's `{seq}`, by month and client: `2026-11 Client Inc.`. */
  issued: Record<string, number>;
  last: number;
}

/**
 * The `{seq}` of the month's invoice to this client: the one it had, so
 * making it again keeps its number; else the one after the last, or the
 * settings' next number when that's higher (the user starts the count
 * there). One count for every client the workspace bills. With the
 * counter that keeps it.
 */
export function invoiceSeq(
  month: string,
  client: string,
  kept: unknown,
  nextNumber: number,
): { seq: number; counter: InvoiceCounter } {
  const counter = isCounter(kept) ? kept : { issued: {}, last: 0 };
  const key = `${month} ${client.trim()}`;
  const had = counter.issued[key];
  if (had !== undefined) return { seq: had, counter };
  const seq = Math.max(nextNumber, counter.last + 1);
  return {
    seq,
    counter: { issued: { ...counter.issued, [key]: seq }, last: seq },
  };
}

function isCounter(value: unknown): value is InvoiceCounter {
  const counter = value as Partial<InvoiceCounter> | null;
  return (
    !!counter &&
    typeof counter.last === 'number' &&
    typeof counter.issued === 'object' &&
    counter.issued !== null
  );
}

/**
 * `INV-2026-007.pdf` (or `.html`): named after its number, so two clients'
 * invoices for a month are two files. A `/` in the number becomes `-`.
 */
export function invoiceFileName(number: string, format: InvoiceFormat = 'PDF') {
  const name = number.replace(/[/\\]+/g, '-').trim() || 'invoice';
  return `${name}.${format === 'HTML' ? 'html' : 'pdf'}`;
}
