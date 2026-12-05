// Minimal: monochrome and quiet on an A4 page,
// then the month's worklog on a second. Light type, tiny capital
// labels, white space instead of rules: who issues it and the number at the
// top, who's billed, who bills and the dates side by side, the one line, and
// the total, the only large thing on the page; notes and terms, then the
// payment details at the foot. System fonts, no script and nothing fetched.
// Every name it uses is in PLACEHOLDERS (invoice.ts).

export const MINIMAL_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Invoice {{invoice.number}}</title>
<style>
  @page { size: A4; margin: 0; }
  :root {
    --ink: #111111;
    --soft: #6b6b6b;
    --faint: #a3a3a3;
    --hair: #ececec;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    color: var(--ink);
    font: 300 9pt/1.6 "Helvetica Neue", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    font-variant-numeric: tabular-nums;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    width: 210mm;
    min-height: 296mm;
    margin: 0 auto;
    padding: 24mm 22mm 18mm;
    display: flex;
    flex-direction: column;
    background: #fff;
  }
  .label {
    font-size: 6pt;
    font-weight: 400;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--faint);
  }
  .lines { white-space: pre-line; }
  .soft { color: var(--soft); }
  .num { text-align: right; white-space: nowrap; }
  /* A number's heading sits over it, on the right. */
  .items th.num { text-align: right; }

  /* Who issues it, and which invoice */
  .head { display: flex; justify-content: space-between; align-items: baseline; gap: 12mm; }
  .brand { font-size: 10pt; font-weight: 400; letter-spacing: 0.02em; }
  .brand-sub { color: var(--soft); }
  .title { text-align: right; }
  .title .number { margin-top: 0.5mm; font-size: 10pt; font-weight: 300; }

  /* Who's billed, who bills, and when */
  .meta { display: grid; grid-template-columns: 1.25fr 1.25fr 1fr; gap: 10mm; margin-top: 20mm; }
  .meta .name { margin-top: 1.5mm; font-weight: 400; }
  .meta .lines, .meta .id { color: var(--soft); }
  .dates { display: grid; grid-template-columns: auto 1fr; gap: 1.5mm 5mm; align-content: start; align-items: baseline; }

  /* The line */
  table { width: 100%; border-collapse: collapse; }
  .items { margin-top: 18mm; }
  .items th { padding: 0 0 3mm; text-align: left; font-weight: 400; }
  .items td { padding: 0; vertical-align: top; }
  .items th.num, .items td.num { padding-left: 8mm; }
  .items .what { font-weight: 400; }
  .items .when { color: var(--soft); }

  /* The totals: the one large thing */
  .sums { width: 80mm; margin: 14mm 0 0 auto; padding-top: 5mm; border-top: 0.5pt solid var(--hair); }
  .totals td { padding: 0.8mm 0; vertical-align: top; color: var(--soft); }
  .totals td:first-child { padding-right: 6mm; white-space: nowrap; }
  .totals .vat-note { white-space: normal; max-width: 54mm; }
  .grand { margin-top: 7mm; text-align: right; }
  .grand .amount { margin-top: 1mm; font-size: 32pt; font-weight: 200; letter-spacing: -0.03em; line-height: 1.05; white-space: nowrap; }
  .grand .currency { font-size: 9pt; font-weight: 300; letter-spacing: 0.1em; margin-left: 2mm; color: var(--soft); }

  /* Notes and terms */
  .notes { display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; margin-top: 14mm; }
  .notes .lines { margin-top: 1.5mm; color: var(--soft); }

  /* How to pay, at the page's foot */
  .foot { margin-top: auto; padding-top: 12mm; }
  .pay { display: flex; flex-wrap: wrap; gap: 3mm 12mm; }
  .pay .value { margin-top: 1mm; }
  .pay .mono { letter-spacing: 0.06em; }
  .sign { display: flex; justify-content: space-between; margin-top: 8mm; color: var(--faint); font-size: 7pt; letter-spacing: 0.04em; }

  .meta, .items tr, .sums, .notes, .foot { break-inside: avoid; }
  /* The worklog, its own page: each issue's hours, adding up to the line's */
  .page.worklog { break-before: page; }
  .worklog .worklog-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12mm; }
  .worklog .worklog-head .what-for { margin-top: 1mm; color: var(--soft); }
  .worklog .items { margin-top: 8mm; }
  .worklog .items .sum td { font-weight: 600; }
</style>
</head>
<body>
<div class="page">
  <header class="head">
    <div>
      <div class="brand">{{issuer.name}}</div>
      {{#issuer.email}}<div class="brand-sub">{{issuer.email}}</div>{{/issuer.email}}
    </div>
    <div class="title">
      <div class="label">Invoice</div>
      <div class="number">{{invoice.number}}</div>
    </div>
  </header>

  <section class="meta">
    <div>
      <div class="label">Billed to</div>
      <div class="name">{{client.name}}</div>
      <div class="lines">{{client.address}}</div>
      {{#client.vatId}}<div class="id">VAT {{client.vatId}}</div>{{/client.vatId}}
      {{#client.registrationNo}}<div class="id">Reg. {{client.registrationNo}}</div>{{/client.registrationNo}}
      {{#client.email}}<div class="id">{{client.email}}</div>{{/client.email}}
    </div>
    <div>
      <div class="label">From</div>
      <div class="name">{{issuer.name}}</div>
      <div class="lines">{{issuer.address}}</div>
      {{#issuer.vatId}}<div class="id">VAT {{issuer.vatId}}</div>{{/issuer.vatId}}
      {{#issuer.registrationNo}}<div class="id">Reg. {{issuer.registrationNo}}</div>{{/issuer.registrationNo}}
    </div>
    <div class="dates">
      <div class="label">Issued</div><div>{{invoice.issueDate}}</div>
      <div class="label">Due</div><div>{{invoice.dueDate}}</div>
      <div class="label">Period</div><div>{{invoice.month}}</div>
    </div>
  </section>

  <table class="items">
    <thead>
      <tr>
        <th class="label">Description</th>
        <th class="label num">Quantity</th>
        <th class="label num">Rate</th>
        <th class="label num">Amount</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>
          <div class="what">{{line.description}}</div>
          <div class="when">{{invoice.month}}</div>
        </td>
        <td class="num">{{line.quantity}} {{line.unit}}</td>
        <td class="num">{{line.unitPrice}}</td>
        <td class="num">{{line.value}}</td>
      </tr>
    </tbody>
  </table>

  <section class="sums">
    <table class="totals">
      <tr><td>Subtotal</td><td class="num">{{subtotal}}</td></tr>
      <tr><td>VAT {{vat.rate}}</td><td class="num vat-note">{{line.vat}}</td></tr>
    </table>
    <div class="grand">
      <div class="label">Total due</div>
      <div class="amount">{{total}}<span class="currency">{{invoice.currency}}</span></div>
    </div>
  </section>

  <section class="notes">
    {{#notes}}<div><div class="label">Notes</div><div class="lines">{{notes}}</div></div>{{/notes}}
    {{#paymentTerms}}<div><div class="label">Terms</div><div class="lines">{{paymentTerms}}</div></div>{{/paymentTerms}}
  </section>

  <footer class="foot">
    {{#issuer.iban}}<div class="pay">
      {{#issuer.bank}}<div><div class="label">Bank</div><div class="value">{{issuer.bank}}</div></div>{{/issuer.bank}}
      <div><div class="label">IBAN</div><div class="value mono">{{issuer.iban}}</div></div>
      {{#issuer.swift}}<div><div class="label">SWIFT / BIC</div><div class="value mono">{{issuer.swift}}</div></div>{{/issuer.swift}}
      <div><div class="label">Reference</div><div class="value">{{invoice.number}}</div></div>
    </div>{{/issuer.iban}}
    <div class="sign">
      <span>{{issuer.name}}</span>
      <span>{{invoice.number}} · {{invoice.issueDate}}</span>
    </div>
  </footer>
</div>
<div class="page worklog">
  <header class="worklog-head">
    <div>
      <div class="label">Worklog</div>
      <div class="what-for">{{invoice.month}} · {{client.name}}</div>
    </div>
    <div class="label">Invoice {{invoice.number}}</div>
  </header>

  <table class="items">
    <thead>
      <tr>
        <th>Issue</th>
        <th class="num">Hours</th>
      </tr>
    </thead>
    <tbody>
      {{#worklog}}<tr>
        <td>
          <div class="what">{{worklog.key}}</div>
          <div class="when">{{worklog.summary}}</div>
        </td>
        <td class="num">{{worklog.hours}} {{line.unit}}</td>
      </tr>{{/worklog}}
      <tr class="sum">
        <td>Total</td>
        <td class="num">{{line.quantity}} {{line.unit}}</td>
      </tr>
    </tbody>
  </table>
</div>
</body>
</html>
`;
