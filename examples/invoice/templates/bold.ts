// Bold: one confident colour on an A4 page,
// then the month's worklog on a second. A full-bleed band across the
// top carries who issues it, "Invoice" and its number, and the dates; then
// who's billed and who bills, the one line, the totals ending in a solid
// block with the amount due in white, notes and terms, and the payment
// details at the foot on a light tint of the same colour. System fonts, no
// script and nothing fetched. Every name it uses is in PLACEHOLDERS
// (invoice.ts).

export const BOLD_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Invoice {{invoice.number}}</title>
<style>
  @page { size: A4; margin: 0; }
  :root {
    --ink: #111a17;
    --soft: #4f5d58;
    --faint: #85928d;
    --rule: #dde4e1;
    --brand: #0b5e4a;
    --brand-deep: #08463a;
    --on-brand: #ffffff;
    --on-brand-soft: rgba(255, 255, 255, 0.72);
    --tint: #ecf4f1;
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
    padding: 0 18mm 14mm;
    display: flex;
    flex-direction: column;
    background: #fff;
  }
  .label {
    font-size: 7pt;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--brand);
  }
  .lines { white-space: pre-line; }
  .num { text-align: right; white-space: nowrap; }
  /* A number's heading sits over it, on the right. */
  .items th.num { text-align: right; }

  /* The band: who issues it, which invoice, and when */
  /* Full bleed: out through the page's side padding. */
  .band {
    margin: 0 -18mm;
    padding: 14mm 18mm 8mm;
    background: var(--brand);
    color: var(--on-brand);
  }
  .band .label { color: var(--on-brand-soft); }
  .head { display: flex; justify-content: space-between; align-items: flex-end; gap: 12mm; }
  .brand { font-size: 16pt; font-weight: 800; letter-spacing: -0.01em; line-height: 1.2; }
  .brand-sub { margin-top: 1mm; color: var(--on-brand-soft); }
  .title { text-align: right; }
  .title h1 { margin: 0; font-size: 32pt; font-weight: 800; letter-spacing: -0.03em; line-height: 0.95; }
  .title .number { margin-top: 2mm; font-size: 11pt; font-weight: 600; color: var(--on-brand-soft); }
  .facts {
    display: grid;
    grid-template-columns: repeat(3, auto) 1fr;
    gap: 0 12mm;
    margin-top: 9mm;
    padding-top: 4mm;
    border-top: 0.75pt solid rgba(255, 255, 255, 0.28);
  }
  .facts .value { margin-top: 0.5mm; font-size: 10.5pt; font-weight: 600; }

  /* Who's billed, and who bills */
  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 12mm; margin-top: 10mm; }
  .party .name { margin-top: 1.5mm; font-size: 11pt; font-weight: 700; }
  .party .lines, .party .id { color: var(--soft); }
  .party .id { margin-top: 0.5mm; }

  /* The line */
  table { width: 100%; border-collapse: collapse; }
  .items { margin-top: 10mm; }
  .items th {
    padding: 0 0 2.5mm;
    text-align: left;
    font-size: 7pt;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--brand);
    border-bottom: 1.5pt solid var(--brand);
  }
  .items td { padding: 4mm 0; vertical-align: top; border-bottom: 0.75pt solid var(--rule); }
  .items th.num, .items td.num { padding-left: 6mm; }
  .items .what { font-weight: 700; font-size: 10.5pt; }
  .items .when { margin-top: 0.5mm; color: var(--soft); }

  /* The totals, ending in the amount due */
  .sums { width: 88mm; margin-top: 5mm; }
  .page > .sums { margin-left: auto; }
  .totals td { padding: 1.4mm 0; vertical-align: top; }
  .totals td:first-child { color: var(--soft); padding-right: 6mm; white-space: nowrap; }
  .totals .vat-note { color: var(--soft); white-space: normal; max-width: 56mm; }
  .grand {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6mm;
    margin-top: 3mm;
    padding: 5mm 6mm;
    background: var(--brand);
    color: var(--on-brand);
    border-radius: 1.5mm;
  }
  .grand .label { color: var(--on-brand-soft); }
  .grand .amount { font-size: 20pt; font-weight: 800; letter-spacing: -0.02em; line-height: 1.1; white-space: nowrap; }
  .grand .currency { font-size: 10pt; font-weight: 700; margin-left: 1.5mm; color: var(--on-brand-soft); }

  /* Notes and terms */
  .notes { display: grid; grid-template-columns: 1fr 1fr; gap: 12mm; margin-top: 10mm; }
  .notes .lines { margin-top: 1mm; color: var(--soft); }

  /* How to pay, at the page's foot */
  .foot { margin-top: auto; padding-top: 10mm; }
  .pay {
    display: grid;
    grid-template-columns: repeat(3, auto) 1fr;
    gap: 3mm 8mm;
    padding: 4.5mm 6mm;
    background: var(--tint);
    border-left: 1.5mm solid var(--brand);
  }
  .pay .value { margin-top: 0.5mm; font-weight: 600; }
  .pay .mono { font-family: "SF Mono", Menlo, Consolas, "Liberation Mono", monospace; font-size: 9pt; letter-spacing: 0.02em; }
  .sign { display: flex; justify-content: space-between; margin-top: 4mm; color: var(--faint); font-size: 8pt; }

  .band, .parties, .items tr, .sums, .notes, .foot { break-inside: avoid; }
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
  <header class="band">
    <div class="head">
      <div>
        <div class="brand">{{issuer.name}}</div>
        {{#issuer.email}}<div class="brand-sub">{{issuer.email}}</div>{{/issuer.email}}
      </div>
      <div class="title">
        <h1>Invoice</h1>
        <div class="number">{{invoice.number}}</div>
      </div>
    </div>
    <div class="facts">
      <div><div class="label">Issued</div><div class="value">{{invoice.issueDate}}</div></div>
      <div><div class="label">Due</div><div class="value">{{invoice.dueDate}}</div></div>
      <div><div class="label">Period</div><div class="value">{{invoice.month}}</div></div>
      <div class="num"><div class="label">Amount due</div><div class="value">{{total}} {{invoice.currency}}</div></div>
    </div>
  </header>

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
