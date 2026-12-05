// The invoice's own template, used until the user puts one of theirs in the
// plugin's folder: an A4 page, then the month's worklog on a second. Who issues it at the top, then the facts at
// a glance (issued, due, period, amount due), who's billed, the one line,
// the totals, notes and terms, and the payment details at the page's foot.
// System fonts, no script and nothing fetched: it prints as is. Every name
// it uses is in PLACEHOLDERS (invoice.ts).

export const DEFAULT_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Invoice {{invoice.number}}</title>
<style>
  @page { size: A4; margin: 0; }
  :root {
    --ink: #16181d;
    --soft: #5b6170;
    --faint: #8a90a0;
    --rule: #e4e6eb;
    --wash: #f5f6f8;
    --accent: #2f4bd8;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    color: var(--ink);
    font: 9.5pt/1.5 -apple-system, BlinkMacSystemFont, "Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif;
    font-variant-numeric: tabular-nums;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    width: 210mm;
    min-height: 296mm;
    margin: 0 auto;
    padding: 20mm 18mm 16mm;
    display: flex;
    flex-direction: column;
    background: #fff;
  }
  .label {
    font-size: 7pt;
    font-weight: 600;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--faint);
  }
  .lines { white-space: pre-line; }
  .soft { color: var(--soft); }

  /* Who issues it, and which invoice */
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12mm; }
  .brand { font-size: 15pt; font-weight: 700; letter-spacing: -0.01em; line-height: 1.2; }
  .brand-sub { margin-top: 1.5mm; color: var(--soft); }
  .title { text-align: right; }
  .title h1 { margin: 0; font-size: 26pt; font-weight: 300; letter-spacing: -0.02em; line-height: 1; }
  .title .number { margin-top: 2.5mm; font-weight: 600; }

  /* The facts at a glance */
  .facts {
    display: grid;
    grid-template-columns: 1fr 1fr 1.2fr 1.4fr;
    margin-top: 14mm;
    border-top: 1.5pt solid var(--ink);
    border-bottom: 0.75pt solid var(--rule);
  }
  .facts > div { padding: 3.5mm 0 3.5mm 4mm; border-left: 0.75pt solid var(--rule); }
  .facts > div:first-child { padding-left: 0; border-left: 0; }
  .facts .value { margin-top: 1mm; font-size: 10.5pt; font-weight: 500; }
  .facts .due .value { font-size: 13pt; font-weight: 700; color: var(--accent); }

  /* Who's billed, and who bills */
  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 12mm; margin-top: 11mm; }
  .party .name { margin-top: 1.5mm; font-size: 11pt; font-weight: 600; }
  .party .lines, .party .id { color: var(--soft); }
  .party .id { margin-top: 1mm; }

  /* The line */
  table { width: 100%; border-collapse: collapse; }
  .items { margin-top: 12mm; }
  .items th {
    padding: 0 0 2.5mm;
    text-align: left;
    font-size: 7pt;
    font-weight: 600;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--faint);
    border-bottom: 0.75pt solid var(--ink);
  }
  .items td { padding: 4.5mm 0; vertical-align: top; border-bottom: 0.75pt solid var(--rule); }
  .items .what { font-weight: 600; font-size: 10.5pt; }
  .items .when { margin-top: 0.5mm; color: var(--soft); }
  .num { text-align: right; white-space: nowrap; }
  /* A number's heading sits over it, on the right. */
  .items th.num { text-align: right; }
  .items th.num, .items td.num { padding-left: 6mm; }

  /* The totals */
  .totals { width: 82mm; margin: 6mm 0 0 auto; }
  .totals td { padding: 1.6mm 0; }
  .totals td:first-child { color: var(--soft); }
  .totals .vat-note { color: var(--soft); white-space: normal; text-align: right; max-width: 50mm; }
  .totals .grand td {
    padding-top: 4mm;
    border-top: 0.75pt solid var(--ink);
    color: var(--ink);
    font-size: 15pt;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .totals .grand td:first-child { font-size: 9.5pt; font-weight: 600; vertical-align: middle; }
  .totals .currency { font-size: 9.5pt; font-weight: 600; color: var(--soft); margin-left: 1.5mm; }

  /* Notes and terms */
  .notes { display: grid; grid-template-columns: 1fr 1fr; gap: 12mm; margin-top: 12mm; }
  .notes .lines { margin-top: 1.5mm; color: var(--soft); }

  /* How to pay, at the page's foot */
  .foot { margin-top: auto; padding-top: 12mm; }
  .pay {
    display: grid;
    grid-template-columns: repeat(3, auto) 1fr;
    gap: 4mm 8mm;
    padding: 5mm 6mm;
    background: var(--wash);
    border-radius: 2mm;
  }
  .pay .value { margin-top: 1mm; font-weight: 500; }
  .pay .mono { font-family: "SF Mono", Menlo, Consolas, "Liberation Mono", monospace; font-size: 9pt; letter-spacing: 0.02em; }
  .sign { display: flex; justify-content: space-between; margin-top: 5mm; color: var(--faint); font-size: 8pt; }

  .facts, .parties, .items tr, .totals, .notes, .foot { break-inside: avoid; }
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
      <h1>Invoice</h1>
      <div class="number">{{invoice.number}}</div>
    </div>
  </header>

  <section class="facts">
    <div><div class="label">Issued</div><div class="value">{{invoice.issueDate}}</div></div>
    <div><div class="label">Due</div><div class="value">{{invoice.dueDate}}</div></div>
    <div><div class="label">Period</div><div class="value">{{invoice.month}}</div></div>
    <div class="due"><div class="label">Amount due</div><div class="value">{{total}} {{invoice.currency}}</div></div>
  </section>

  <section class="parties">
    <div class="party">
      <div class="label">Billed to</div>
      <div class="name">{{client.name}}</div>
      <div class="lines">{{client.address}}</div>
      {{#client.vatId}}<div class="id">VAT {{client.vatId}}</div>{{/client.vatId}}
      {{#client.registrationNo}}<div class="id">Reg. {{client.registrationNo}}</div>{{/client.registrationNo}}
      {{#client.email}}<div class="id">{{client.email}}</div>{{/client.email}}
    </div>
    <div class="party">
      <div class="label">From</div>
      <div class="name">{{issuer.name}}</div>
      <div class="lines">{{issuer.address}}</div>
      {{#issuer.vatId}}<div class="id">VAT {{issuer.vatId}}</div>{{/issuer.vatId}}
      {{#issuer.registrationNo}}<div class="id">Reg. {{issuer.registrationNo}}</div>{{/issuer.registrationNo}}
    </div>
  </section>

  <table class="items">
    <thead>
      <tr>
        <th>Description</th>
        <th class="num">Quantity</th>
        <th class="num">Rate</th>
        <th class="num">Amount</th>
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

  <table class="totals">
    <tr><td>Subtotal</td><td class="num">{{subtotal}}</td></tr>
    <tr><td>VAT {{vat.rate}}</td><td class="num vat-note">{{line.vat}}</td></tr>
    <tr class="grand"><td>Total due</td><td class="num">{{total}}<span class="currency">{{invoice.currency}}</span></td></tr>
  </table>

  <section class="notes">
    {{#notes}}<div><div class="label">Notes</div><div class="lines">{{notes}}</div></div>{{/notes}}
    {{#paymentTerms}}<div><div class="label">Terms</div><div class="lines">{{paymentTerms}}</div></div>{{/paymentTerms}}
  </section>

  <footer class="foot">
    {{#issuer.iban}}<div class="pay">
      {{#issuer.bank}}<div><div class="label">Bank</div><div class="value">{{issuer.bank}}</div></div>{{/issuer.bank}}
      <div><div class="label">IBAN</div><div class="value mono">{{issuer.iban}}</div></div>
      {{#issuer.swift}}<div><div class="label">SWIFT / BIC</div><div class="value mono">{{issuer.swift}}</div></div>{{/issuer.swift}}
      <div class="num"><div class="label">Reference</div><div class="value">{{invoice.number}}</div></div>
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
