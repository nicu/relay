// Classic: a traditional, serif invoice on an A4 page,
// then the month's worklog on a second. The issuer centred
// at the top, a double rule, INVOICE in spaced capitals and its number, the
// facts in a ruled row, who's billed and who bills, the one line between
// fine rules, the totals closed by a double rule, notes and terms, and the
// payment details at the foot. System serif fonts, no script and nothing
// fetched. Every name it uses is in PLACEHOLDERS (invoice.ts).

export const CLASSIC_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Invoice {{invoice.number}}</title>
<style>
  @page { size: A4; margin: 0; }
  :root {
    --ink: #1d1b18;
    --soft: #55504a;
    --faint: #8a837a;
    --rule: #1d1b18;
    --hair: #cfc9bf;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    color: var(--ink);
    font: 10pt/1.45 "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
    font-variant-numeric: tabular-nums lining-nums;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    width: 210mm;
    min-height: 296mm;
    margin: 0 auto;
    padding: 18mm 20mm 14mm;
    display: flex;
    flex-direction: column;
    background: #fff;
  }
  .label {
    font-size: 7.5pt;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    font-variant: small-caps;
    color: var(--faint);
  }
  .lines { white-space: pre-line; }
  .num { text-align: right; white-space: nowrap; }
  /* A number's heading sits over it, on the right. */
  .items th.num { text-align: right; }

  /* Who issues it, then the title between rules */
  .head { text-align: center; }
  .brand { font-size: 15pt; font-weight: 600; letter-spacing: 0.04em; }
  .brand-sub { margin-top: 0.5mm; color: var(--soft); font-style: italic; }
  .title {
    margin-top: 6mm;
    padding: 4mm 0 3.5mm;
    border-top: 2.25pt double var(--rule);
    border-bottom: 0.5pt solid var(--rule);
    text-align: center;
  }
  .title h1 { margin: 0; font-size: 21pt; font-weight: 400; letter-spacing: 0.42em; padding-left: 0.42em; line-height: 1.1; }
  .title .number { margin-top: 1.5mm; font-style: italic; color: var(--soft); }

  /* The facts in a ruled row */
  .facts {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    border-bottom: 0.5pt solid var(--hair);
    text-align: center;
  }
  .facts > div { padding: 3mm 2mm; }
  .facts > div + div { border-left: 0.5pt solid var(--hair); }
  .facts .value { margin-top: 0.5mm; font-size: 10.5pt; }
  .facts .due .value { font-weight: 700; }

  /* Who's billed, and who bills */
  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 14mm; margin-top: 9mm; }
  .party .name { margin-top: 1mm; font-size: 11.5pt; font-weight: 600; }
  .party .lines, .party .id { color: var(--soft); }
  .party .id { margin-top: 0.5mm; }

  /* The line */
  table { width: 100%; border-collapse: collapse; }
  .items { margin-top: 10mm; border-top: 2.25pt double var(--rule); }
  .items th {
    padding: 2.5mm 0 2mm;
    text-align: left;
    font-size: 7.5pt;
    font-weight: 400;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--faint);
    border-bottom: 0.5pt solid var(--rule);
  }
  .items td { padding: 4mm 0; vertical-align: top; border-bottom: 0.5pt solid var(--rule); }
  .items th.num, .items td.num { padding-left: 7mm; }
  .items .what { font-size: 11pt; }
  .items .when { margin-top: 0.5mm; color: var(--soft); font-style: italic; }

  /* The totals */
  .totals { width: 86mm; margin: 4mm 0 0 auto; }
  .totals td { padding: 1.3mm 0; vertical-align: top; }
  .totals td:first-child { color: var(--soft); font-style: italic; padding-right: 6mm; white-space: nowrap; }
  .totals .vat-note { color: var(--soft); white-space: normal; max-width: 56mm; }
  .totals .grand td {
    padding-top: 3mm;
    border-top: 2.25pt double var(--rule);
    color: var(--ink);
    font-size: 15pt;
    font-weight: 700;
    font-style: normal;
    vertical-align: baseline;
  }
  .totals .grand td:first-child { font-size: 10pt; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; }
  .totals .currency { font-size: 10pt; font-weight: 400; color: var(--soft); margin-left: 1.5mm; }

  /* Notes and terms */
  .notes { display: grid; grid-template-columns: 1fr 1fr; gap: 14mm; margin-top: 10mm; }
  .notes .lines { margin-top: 1mm; color: var(--soft); }

  /* How to pay, at the page's foot */
  .foot { margin-top: auto; padding-top: 10mm; }
  .pay {
    display: grid;
    grid-template-columns: repeat(4, auto);
    justify-content: space-between;
    gap: 3mm 6mm;
    padding: 3.5mm 0;
    border-top: 0.5pt solid var(--rule);
    border-bottom: 2.25pt double var(--rule);
  }
  .pay .value { margin-top: 0.5mm; }
  .pay .mono { letter-spacing: 0.04em; }
  .sign { margin-top: 4mm; text-align: center; color: var(--faint); font-size: 8.5pt; font-style: italic; }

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
    <div class="brand">{{issuer.name}}</div>
    {{#issuer.email}}<div class="brand-sub">{{issuer.email}}</div>{{/issuer.email}}
  </header>

  <section class="title">
    <h1>INVOICE</h1>
    <div class="number">No. {{invoice.number}}</div>
  </section>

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
    <tr class="grand"><td>Total</td><td class="num">{{total}}<span class="currency">{{invoice.currency}}</span></td></tr>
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
    <div class="sign">{{issuer.name}} · {{invoice.number}} · {{invoice.issueDate}}</div>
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
