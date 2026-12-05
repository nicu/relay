// Ledger: compact and boxed, an accountant's document on an A4 page,
// then the month's worklog on a second. Who
// issues it beside INVOICE and its number, the facts in a ruled grid, both
// parties in bordered cells, the one line in a fully ruled table, notes and
// terms beside a totals grid, and the payment details in a grid at the
// foot. Figures in monospace. System fonts, no script and nothing fetched.
// Every name it uses is in PLACEHOLDERS (invoice.ts).

export const LEDGER_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Invoice {{invoice.number}}</title>
<style>
  @page { size: A4; margin: 0; }
  :root {
    --ink: #1b1d1f;
    --soft: #50555b;
    --faint: #7c8288;
    --box: #2a2d31;
    --cell: #a9aeb4;
    --shade: #eef0ec;
    --mono: "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    color: var(--ink);
    font: 8.5pt/1.45 -apple-system, BlinkMacSystemFont, "Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif;
    font-variant-numeric: tabular-nums slashed-zero;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    width: 210mm;
    min-height: 296mm;
    margin: 0 auto;
    padding: 16mm 16mm 14mm;
    display: flex;
    flex-direction: column;
    background: #fff;
  }
  .label {
    font-size: 6.5pt;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--faint);
  }
  .lines { white-space: pre-line; }
  .soft { color: var(--soft); }
  .mono { font-family: var(--mono); font-size: 8pt; }
  .num { text-align: right; white-space: nowrap; }
  /* A number's heading sits over it, on the right. */
  .items th.num { text-align: right; }

  /* Boxes: an outer rule, cells split by finer ones */
  .box { border: 0.75pt solid var(--box); }
  .grid { display: grid; }
  .grid > * { padding: 2mm 3mm; border-left: 0.5pt solid var(--cell); }
  .grid > :first-child { border-left: 0; }
  .grid .value { margin-top: 0.5mm; font-weight: 600; }

  /* Who issues it, and which invoice */
  .head { display: grid; grid-template-columns: 1fr auto; align-items: stretch; }
  .head > * { padding: 3mm 4mm; }
  .brand { font-size: 12pt; font-weight: 700; line-height: 1.25; }
  .brand-sub { margin-top: 0.5mm; color: var(--soft); }
  .title { background: var(--ink); color: #fff; text-align: right; min-width: 58mm; }
  .title h1 { margin: 0; font-size: 15pt; font-weight: 700; letter-spacing: 0.24em; line-height: 1.2; }
  .title .number { margin-top: 1mm; font-family: var(--mono); font-size: 9.5pt; }

  /* The facts */
  .facts { grid-template-columns: repeat(3, 1fr) 1.4fr; border-top: 0; }
  .facts .due { background: var(--shade); }
  .facts .due .value { font-family: var(--mono); font-size: 10pt; }

  /* Who's billed, and who bills */
  .parties { grid-template-columns: 1fr 1fr; margin-top: 4mm; }
  .parties > * { padding: 0; }
  .party .label { padding: 1.5mm 3mm; background: var(--shade); border-bottom: 0.5pt solid var(--cell); color: var(--soft); }
  .party .body { padding: 2mm 3mm 2.5mm; }
  .party .name { font-size: 9.5pt; font-weight: 700; }
  .party .lines { color: var(--soft); }
  .party .ids { display: grid; grid-template-columns: auto 1fr; gap: 0 3mm; margin-top: 1mm; }
  .party .ids .k { color: var(--faint); }

  /* The line */
  table { width: 100%; border-collapse: collapse; }
  .items { margin-top: 4mm; border: 0.75pt solid var(--box); }
  .items th, .items td { padding: 2mm 3mm; border: 0.5pt solid var(--cell); vertical-align: top; }
  .items th {
    text-align: left;
    font-size: 6.5pt;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--soft);
    background: var(--shade);
    border-bottom: 0.75pt solid var(--box);
  }
  .items .idx { width: 8mm; color: var(--faint); }
  .items .what { font-weight: 600; }
  .items td.num { font-family: var(--mono); font-size: 8pt; }

  /* Notes and terms beside the totals */
  .close { display: grid; grid-template-columns: 1fr 80mm; gap: 4mm; margin-top: 4mm; align-items: start; }
  .notes > div + div { border-top: 0.5pt solid var(--cell); }
  .notes > div { padding: 2mm 3mm; }
  .notes .lines { margin-top: 0.5mm; color: var(--soft); }
  .notes:empty { border: 0; }
  .totals td { padding: 1.8mm 3mm; border-bottom: 0.5pt solid var(--cell); vertical-align: top; }
  .totals td:first-child { color: var(--soft); white-space: nowrap; border-right: 0.5pt solid var(--cell); width: 26mm; }
  .totals td.num { font-family: var(--mono); font-size: 8pt; }
  .totals td.vat-note { white-space: normal; font-family: inherit; font-size: 8pt; color: var(--soft); }
  .totals .grand td { border-top: 0.75pt solid var(--box); border-bottom: 0; background: var(--shade); color: var(--ink); font-weight: 700; vertical-align: middle; }
  .totals .grand td.num { font-size: 11pt; }
  .totals .currency { margin-left: 1.5mm; font-size: 8pt; color: var(--soft); }

  /* How to pay, at the page's foot */
  .foot { margin-top: auto; padding-top: 8mm; }
  .pay { grid-template-columns: auto 1.6fr auto 1fr; }
  .pay > div { padding: 2mm 3mm; }
  .pay .head-cell { display: flex; align-items: center; background: var(--shade); }
  .sign { display: flex; justify-content: space-between; margin-top: 2.5mm; color: var(--faint); font-size: 7pt; font-family: var(--mono); }

  .head, .facts, .parties, .items tr, .close, .foot { break-inside: avoid; }
  /* The worklog, its own page: each issue's hours, adding up to the line's */
  .page.worklog { break-before: page; }
  .worklog .worklog-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12mm; }
  .worklog .worklog-head .what-for { margin-top: 1mm; color: var(--soft); }
  .worklog .items { margin-top: 8mm; }
  .worklog .items .sum td { font-weight: 600; }
  .worklog tbody { counter-reset: row; }
  .worklog tbody tr:not(.sum) { counter-increment: row; }
  .worklog .count::before { content: counter(row); }
</style>
</head>
<body>
<div class="page">
  <header class="head box">
    <div>
      <div class="brand">{{issuer.name}}</div>
      {{#issuer.email}}<div class="brand-sub">{{issuer.email}}</div>{{/issuer.email}}
    </div>
    <div class="title">
      <h1>INVOICE</h1>
      <div class="number">{{invoice.number}}</div>
    </div>
  </header>

  <section class="facts box grid">
    <div><div class="label">Issued</div><div class="value mono">{{invoice.issueDate}}</div></div>
    <div><div class="label">Due</div><div class="value mono">{{invoice.dueDate}}</div></div>
    <div><div class="label">Period</div><div class="value">{{invoice.month}}</div></div>
    <div class="due num"><div class="label">Amount due</div><div class="value">{{total}} {{invoice.currency}}</div></div>
  </section>

  <section class="parties box grid">
    <div class="party">
      <div class="label">Billed to</div>
      <div class="body">
        <div class="name">{{client.name}}</div>
        <div class="lines">{{client.address}}</div>
        <div class="ids">
          {{#client.vatId}}<span class="k">VAT</span><span class="mono">{{client.vatId}}</span>{{/client.vatId}}
          {{#client.registrationNo}}<span class="k">Reg.</span><span class="mono">{{client.registrationNo}}</span>{{/client.registrationNo}}
          {{#client.email}}<span class="k">Email</span><span>{{client.email}}</span>{{/client.email}}
        </div>
      </div>
    </div>
    <div class="party">
      <div class="label">From</div>
      <div class="body">
        <div class="name">{{issuer.name}}</div>
        <div class="lines">{{issuer.address}}</div>
        <div class="ids">
          {{#issuer.vatId}}<span class="k">VAT</span><span class="mono">{{issuer.vatId}}</span>{{/issuer.vatId}}
          {{#issuer.registrationNo}}<span class="k">Reg.</span><span class="mono">{{issuer.registrationNo}}</span>{{/issuer.registrationNo}}
        </div>
      </div>
    </div>
  </section>

  <table class="items">
    <thead>
      <tr>
        <th class="idx">#</th>
        <th>Description</th>
        <th>Period</th>
        <th class="num">Quantity</th>
        <th class="num">Rate</th>
        <th class="num">Amount</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="idx mono">1</td>
        <td class="what">{{line.description}}</td>
        <td>{{invoice.month}}</td>
        <td class="num">{{line.quantity}} {{line.unit}}</td>
        <td class="num">{{line.unitPrice}}</td>
        <td class="num">{{line.value}}</td>
      </tr>
    </tbody>
  </table>

  <section class="close">
    <div class="notes box">{{#notes}}<div><div class="label">Notes</div><div class="lines">{{notes}}</div></div>{{/notes}}{{#paymentTerms}}<div><div class="label">Terms</div><div class="lines">{{paymentTerms}}</div></div>{{/paymentTerms}}</div>
    <table class="totals box">
      <tr><td>Subtotal</td><td class="num">{{subtotal}}</td></tr>
      <tr><td>VAT {{vat.rate}}</td><td class="num vat-note">{{line.vat}}</td></tr>
      <tr class="grand"><td>Total due</td><td class="num">{{total}}<span class="currency">{{invoice.currency}}</span></td></tr>
    </table>
  </section>

  <footer class="foot">
    {{#issuer.iban}}<div class="pay box grid">
      <div class="head-cell label">Pay to</div>
      <div><div class="label">IBAN</div><div class="value mono">{{issuer.iban}}</div>{{#issuer.bank}}<div class="soft">{{issuer.bank}}</div>{{/issuer.bank}}</div>
      <div>{{#issuer.swift}}<div class="label">SWIFT / BIC</div><div class="value mono">{{issuer.swift}}</div>{{/issuer.swift}}</div>
      <div class="num"><div class="label">Reference</div><div class="value mono">{{invoice.number}}</div></div>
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
        <th class="idx">#</th>
        <th>Issue</th>
        <th>Summary</th>
        <th class="num">Hours</th>
      </tr>
    </thead>
    <tbody>
      {{#worklog}}<tr>
        <td class="idx mono count"></td>
        <td class="what mono">{{worklog.key}}</td>
        <td>{{worklog.summary}}</td>
        <td class="num">{{worklog.hours}} {{line.unit}}</td>
      </tr>{{/worklog}}
      <tr class="sum">
        <td class="idx"></td>
        <td colspan="2">Total</td>
        <td class="num">{{line.quantity}} {{line.unit}}</td>
      </tr>
    </tbody>
  </table>
</div>
</body>
</html>
`;
