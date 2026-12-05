// The templates Invoice ships, by the name its Template setting picks them
// by, and the sample invoice their previews show (never the user's data).

import { DEFAULT_TEMPLATE } from '../default-template';
import {
  DEFAULT_SETTINGS,
  makeInvoice,
  type InvoiceSettings,
  type InvoiceWorklog,
} from '../invoice';
import { fillTemplate, lockDown } from '../template';
import { BOLD_TEMPLATE } from './bold';
import { CLASSIC_TEMPLATE } from './classic';
import { LEDGER_TEMPLATE } from './ledger';
import { MINIMAL_TEMPLATE } from './minimal';

/** Relay's own templates, in the setting's order; the first is the default. */
export const TEMPLATES: Record<string, string> = {
  Modern: DEFAULT_TEMPLATE,
  Classic: CLASSIC_TEMPLATE,
  Bold: BOLD_TEMPLATE,
  Minimal: MINIMAL_TEMPLATE,
  Ledger: LEDGER_TEMPLATE,
};

/** The Template setting's last choice: the user's template.html. */
export const OWN_TEMPLATE = 'Your own (template.html)';

/** Who bills whom in the previews: every field filled, so each shows all it can. */
const SAMPLE: InvoiceSettings = {
  ...DEFAULT_SETTINGS,
  issuer: {
    name: 'Ana Popescu Consulting SRL',
    address: 'Strada Lalelelor 12, ap. 4\n010101 București\nRomania',
    vatId: 'RO12345678',
    registrationNo: 'J40/1234/2019',
    email: 'ana@example.com',
    bank: 'Banca Transilvania',
    iban: 'RO49 AAAA 1B31 0075 9384 0000',
    swift: 'BTRLRO22',
  },
  client: {
    name: 'Northwind Software GmbH',
    address: 'Friedrichstraße 68\n10117 Berlin\nGermany',
    vatId: 'DE123456789',
    registrationNo: '',
    email: 'accounts@northwind.example',
  },
  currency: 'EUR',
  rate: 30,
  description: 'Software development services',
  vatNote: 'Reverse charge, art. 196 Directive 2006/112/EC',
  notes:
    'Hours as logged for the period; the timesheet is available on request.',
  paymentTerms:
    'Payment within 30 days by bank transfer.\nPlease quote the invoice number.',
  dateFormat: 'DD.MM.YYYY',
};

/** Each template filled with the sample invoice (November 2026, 120 hours at 30), as it prints. */
export function templatePreviews(): Record<string, string> {
  const day = (date: number) => new Date(2026, 10, date, 10).getTime();
  const issues = [
    ['NW-118', 'Price list error states'],
    ['NW-112', 'Supplier price list import'],
    ['NW-204', 'Shipment ETA on the order page'],
    ['NW-220', 'Release checklist for 4.2'],
  ];
  const worklogs: InvoiceWorklog[] = Array.from({ length: 20 }, (_, at) => {
    const [issueKey, issueSummary] = issues[at % issues.length];
    return {
      issueKey,
      issueSummary,
      startedAt: day(at + 2),
      seconds: 6 * 3600,
    };
  });
  const days = Array.from(
    { length: 30 },
    (_, at) => `2026-11-${String(at + 1).padStart(2, '0')}`,
  );
  const { values, lists } = makeInvoice({
    worklogs,
    days,
    settings: SAMPLE,
    seq: 7,
    today: '2026-12-01',
  });
  return Object.fromEntries(
    Object.entries(TEMPLATES).map(([name, template]) => [
      name,
      lockDown(fillTemplate(template, values, lists).html),
    ]),
  );
}
