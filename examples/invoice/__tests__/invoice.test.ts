// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { monthDays } from '../../common/month';
import { OWN_TEMPLATE, templatePreviews, TEMPLATES } from '../templates';
import {
  addDays,
  DEFAULT_SETTINGS,
  formatDay,
  hours,
  hundredthsOn,
  invoiceFileName,
  issueHundredths,
  invoiceNumber,
  invoiceSeq,
  invoiceSettingsOf,
  invoiceTotals,
  makeInvoice,
  money,
  PLACEHOLDERS,
  WORKLOG_PLACEHOLDERS,
  type InvoiceSettings,
  type InvoiceWorklog,
} from '../invoice';
import manifest from '../plugin.json';
import { escapeHtml, fillTemplate, LOCKED_DOWN, lockDown } from '../template';

const log = (
  day: string,
  minutes: number,
  issueKey = 'NW-1',
): InvoiceWorklog => {
  const [year, month, date] = day.split('-').map(Number);
  return {
    issueKey,
    issueSummary: `${issueKey} summary`,
    startedAt: new Date(year, month - 1, date, 10).getTime(),
    seconds: minutes * 60,
  };
};

const settings = (over: Partial<InvoiceSettings> = {}): InvoiceSettings => ({
  ...DEFAULT_SETTINGS,
  rate: 30,
  ...over,
});

describe('Invoice math', () => {
  it('bills only the month’s logged time, to the hundredth of an hour', () => {
    const days = monthDays('2026-11-15');
    const worklogs = [
      log('2026-11-02', 8 * 60),
      log('2026-11-30', 20),
      // The weeks read around the month: left out.
      log('2026-10-31', 8 * 60),
      log('2026-12-01', 8 * 60),
    ];
    // 8h 20m = 8.333… hours
    expect(hundredthsOn(worklogs, days)).toBe(833);
  });

  it('values the hours at the rate, then VAT on the value, each to the cent', () => {
    expect(invoiceTotals(12000, 30, 0)).toEqual({
      hundredths: 12000,
      rateCents: 3000,
      valueCents: 360000,
      vatCents: 0,
      totalCents: 360000,
    });
    // 8.33h × 45.50 = 379.015 → 379.02; VAT 19% = 72.0138 → 72.01
    expect(invoiceTotals(833, 45.5, 19)).toMatchObject({
      valueCents: 37902,
      vatCents: 7201,
      totalCents: 45103,
    });
  });

  it('writes money with two decimals and hours without trailing zeros', () => {
    expect(money(360000)).toBe('3600.00');
    expect(money(5)).toBe('0.05');
    expect(money(0)).toBe('0.00');
    expect(hours(12000)).toBe('120');
    expect(hours(12050)).toBe('120.5');
    expect(hours(833)).toBe('8.33');
  });

  it('numbers an invoice from its pattern, the month and the sequence', () => {
    expect(invoiceNumber('INV-{YYYY}-{seq:3}', '2026-11-27', 7)).toBe(
      'INV-2026-007',
    );
    expect(invoiceNumber('{YYYY}/{MM}/{seq}', '2026-03-01', 12)).toBe(
      '2026/03/12',
    );
    expect(invoiceNumber('RLY {seq:2}', '2026-03-01', 123)).toBe('RLY 123');
  });

  it('dates the due day after the issue day, across months, as the settings write it', () => {
    expect(addDays('2026-11-30', 30)).toBe('2026-12-30');
    expect(addDays('2026-12-15', 30)).toBe('2027-01-14');
    expect(formatDay('2026-12-03', 'DD.MM.YYYY')).toBe('03.12.2026');
    expect(formatDay('2026-12-03', 'MM/DD/YYYY')).toBe('12/03/2026');
    expect(formatDay('2026-12-03', 'YYYY-MM-DD')).toBe('2026-12-03');
  });

  it('fills every placeholder, with the VAT note when there is no VAT', () => {
    const days = monthDays('2026-11-01');
    const worklogs = [log('2026-11-02', 120 * 60)];
    const reverse = makeInvoice({
      worklogs,
      days,
      settings: settings({ vatNote: 'Reverse charge', nextNumber: 9 }),
      seq: 9,
      today: '2026-12-03',
    });
    expect(Object.keys(reverse.values).sort()).toEqual(
      Object.keys(PLACEHOLDERS).sort(),
    );
    expect(reverse.values).toMatchObject({
      'invoice.number': 'INV-2026-009',
      'invoice.month': 'November 2026',
      'invoice.issueDate': '2026-12-03',
      'invoice.dueDate': '2027-01-02',
      'line.quantity': '120',
      'line.unitPrice': '30.00',
      'line.value': '3600.00',
      'line.vat': 'Reverse charge',
      vatTotal: '0.00',
      total: '3600.00',
    });

    const taxed = makeInvoice({
      worklogs,
      days,
      settings: settings({ vatRate: 19 }),
      seq: 1,
      today: '2026-12-03',
    });
    expect(taxed.values).toMatchObject({
      'line.vat': '684.00',
      'vat.rate': '19%',
      total: '4284.00',
    });
  });

  it('lists the month’s worklog by issue, its hours adding up to the line’s', () => {
    const days = monthDays('2026-11-01');
    // Thirds of an hour: each rounds, the rows still add up.
    const invoice = makeInvoice({
      worklogs: [
        log('2026-11-02', 20, 'NW-2'),
        log('2026-11-03', 20, 'NW-3'),
        log('2026-11-04', 20, 'NW-4'),
        log('2026-11-05', 120, 'NW-4'),
        log('2026-10-31', 600, 'NW-9'),
      ],
      days,
      settings: settings(),
      seq: 1,
      today: '2026-12-03',
    });
    expect(invoice.values['line.quantity']).toBe('3');
    expect(invoice.lists.worklog).toEqual([
      {
        'worklog.key': 'NW-4',
        'worklog.summary': 'NW-4 summary',
        'worklog.hours': '2.34',
      },
      {
        'worklog.key': 'NW-2',
        'worklog.summary': 'NW-2 summary',
        'worklog.hours': '0.33',
      },
      {
        'worklog.key': 'NW-3',
        'worklog.summary': 'NW-3 summary',
        'worklog.hours': '0.33',
      },
    ]);
    expect(
      issueHundredths(
        [
          { key: 'A', summary: '', seconds: 1200 },
          { key: 'B', summary: '', seconds: 1200 },
          { key: 'C', summary: '', seconds: 1200 },
        ],
        100,
      ),
    ).toEqual([34, 33, 33]);
  });

  it('names the file after its number, as what it is', () => {
    expect(invoiceFileName('INV-2026-007')).toBe('INV-2026-007.pdf');
    expect(invoiceFileName('7/2026', 'HTML')).toBe('7-2026.html');
  });
});

describe('Invoice template', () => {
  it('escapes values, so a name is never markup', () => {
    expect(escapeHtml(`<b>"A & B's"</b>`)).toBe(
      '&lt;b&gt;&quot;A &amp; B&#39;s&quot;&lt;/b&gt;',
    );
    expect(
      fillTemplate('<p>{{ client.name }}</p>', {
        'client.name': '<script>x</script>',
      }).html,
    ).toBe('<p>&lt;script&gt;x&lt;/script&gt;</p>');
  });

  it('keeps a section only when its value is not empty', () => {
    const template =
      '{{#vatId}}VAT: {{vatId}}{{/vatId}}|{{#iban}}[{{#swift}}S{{/swift}}]{{/iban}}';
    expect(
      fillTemplate(template, { vatId: 'RO1', iban: 'X', swift: '' }).html,
    ).toBe('VAT: RO1|[]');
    expect(
      fillTemplate(template, { vatId: ' ', iban: '', swift: 'S' }).html,
    ).toBe('|');
  });

  it('repeats a list’s section once per row, even inside another section', () => {
    const template =
      '{{#shown}}<ul>{{#rows}}<li>{{row.key}} {{unit}}</li>{{/rows}}</ul>{{/shown}}';
    const rows = [{ 'row.key': 'A-1' }, { 'row.key': '{{unit}}<b>' }];
    expect(
      fillTemplate(template, { shown: 'y', unit: 'h' }, { rows }).html,
    ).toBe(
      '<ul><li>A-1 h</li><li>&#123;&#123;unit&#125;&#125;&lt;b&gt; h</li></ul>',
    );
    expect(
      fillTemplate(template, { shown: 'y', unit: 'h' }, { rows: [] }).html,
    ).toBe('<ul></ul>');
  });

  it('fills a name it does not know as empty and reports it once', () => {
    expect(
      fillTemplate('{{totl}} {{totl}} {{total}}', { total: '1.00' }),
    ).toEqual({
      html: '  1.00',
      unknown: ['totl'],
    });
  });

  it('each template Relay ships uses only known names, fetches nothing and runs no script', () => {
    const values = Object.fromEntries(
      Object.keys(PLACEHOLDERS).map((name) => [name, 'x']),
    );
    const row = {
      'worklog.key': 'NW-118',
      'worklog.summary': 'x',
      'worklog.hours': '1',
    };
    for (const [name, template] of Object.entries(TEMPLATES)) {
      const { html, unknown } = fillTemplate(template, values, {
        worklog: [row],
      });
      expect(unknown, name).toEqual([]);
      // The worklog, a page of its own after the invoice's.
      expect(html, name).toMatch(/class="page worklog"[\s\S]*NW-118/);
      expect(html, name).not.toMatch(/\{\{|\}\}|<script|https?:|url\(/i);
      expect(html, name).toMatch(/@page\s*\{\s*size:\s*A4/);
    }
  });

  it('previews each template with the sample invoice, locked down', () => {
    const pages = templatePreviews();
    expect(Object.keys(pages)).toEqual(Object.keys(TEMPLATES));
    for (const page of Object.values(pages)) {
      expect(page).toContain('Content-Security-Policy');
      expect(page).toContain('Northwind Software GmbH');
      expect(page).toContain('Price list error states');
      expect(page).not.toMatch(/\{\{/);
    }
  });
});

describe('Invoice settings', () => {
  it('reads the dialog’s values, a default where one is missing or wrong', () => {
    const read = invoiceSettingsOf({
      'issuer.name': 'Ana SRL',
      'issuer.iban': 'RO49 AAAA',
      'client.name': 'Client Inc.',
      rate: 30.5,
      vatRate: 19,
      dueDays: 14.7,
      nextNumber: -3,
      dateFormat: 'whenever',
      numberPattern: '',
      template: '<html>',
      format: 'Word',
    });
    expect(read).toMatchObject({
      issuer: { name: 'Ana SRL', iban: 'RO49 AAAA', vatId: '' },
      client: { name: 'Client Inc.' },
      rate: 30.5,
      vatRate: 19,
      dueDays: 14,
      nextNumber: 1,
      dateFormat: DEFAULT_SETTINGS.dateFormat,
      numberPattern: DEFAULT_SETTINGS.numberPattern,
      currency: DEFAULT_SETTINGS.currency,
      format: 'PDF',
    });
    expect(invoiceSettingsOf({ format: 'HTML' }).format).toBe('HTML');
  });

  it('its manifest asks for every setting the invoice reads, and lists every name', () => {
    const keys = manifest.settings.map((field) => field.key);
    const read = invoiceSettingsOf(
      Object.fromEntries(keys.map((key) => [key, key])),
    );
    // Each text setting the dialog holds reaches the invoice.
    expect(read.issuer.name).toBe('issuer.name');
    expect(read.client.email).toBe('client.email');
    expect(read.vatNote).toBe('vatNote');
    expect(read.paymentTerms).toBe('paymentTerms');
    const own = manifest.settings.find((field) => field.key === 'templateFile');
    expect(own?.names).toEqual({ ...PLACEHOLDERS, ...WORKLOG_PLACEHOLDERS });
    // The Template setting offers each of Relay's, then the user's own.
    const template = manifest.settings.find(
      (field) => field.key === 'template',
    );
    expect(template?.choices).toEqual([
      ...Object.keys(TEMPLATES),
      OWN_TEMPLATE,
    ]);
    expect(template?.preview).toBe(true);
  });

  it('numbers each month once: made again, it keeps its number', () => {
    const first = invoiceSeq('2026-10', 'A', null, 7);
    expect(first.seq).toBe(7);
    const next = invoiceSeq('2026-11', 'A', first.counter, 1);
    expect(next.seq).toBe(8);
    const again = invoiceSeq('2026-10', 'A ', next.counter, 1);
    expect(again.seq).toBe(7);
    expect(again.counter).toBe(next.counter);
    // Another client, the same month: the count goes on.
    const other = invoiceSeq('2026-11', 'B', next.counter, 1);
    expect(other.seq).toBe(9);
    // The settings' next number, set higher, starts the count there.
    expect(invoiceSeq('2026-12', 'A', next.counter, 20).seq).toBe(20);
    // Kept data that isn't a counter starts afresh.
    expect(invoiceSeq('2026-12', 'A', 'junk', 1).seq).toBe(1);
  });

  it('locks the page down: no script, nothing fetched', () => {
    const meta = `<meta http-equiv="Content-Security-Policy" content="${LOCKED_DOWN}">`;
    expect(
      lockDown('<html><head lang="en"><title>x</title></head></html>'),
    ).toBe(`<html><head lang="en">\n${meta}<title>x</title></head></html>`);
    expect(lockDown('<!doctype html><p>{{total}}</p>')).toBe(
      `<!DOCTYPE html>\n<head>${meta}</head>\n<p>{{total}}</p>`,
    );
    expect(LOCKED_DOWN).toMatch(/default-src 'none'/);
    expect(LOCKED_DOWN).not.toMatch(/script-src|https?:/);
  });
});
