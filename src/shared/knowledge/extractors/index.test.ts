import { describe, expect, it } from 'vitest';
import { fixtureReleases, issue } from '../../../test/knowledge/fixture';
import { doc, p } from '../../../test/knowledge/text/adf';
import { ADR, TEXT_ITEMS } from '../../../test/knowledge/text/items';
import { byCodeUnits } from '../hash';
import { knowledgeHash, project } from '../project';
import { passageStatus } from '../status';
import type { Extractors, KnowledgeSet } from '../types';
import { TEXT_EXTRACTORS } from '.';

const EXTRACTORS: Extractors = { ...TEXT_EXTRACTORS, code: [] };

const where = (set: KnowledgeSet, passageId: string) => {
  const passage = set.passages.find((one) => one.id === passageId)!;
  return `${passage.itemId.replace(/^jira:/, '')} ${passage.locator}`;
};

/** A statement on one line: where · kind · modality · polarity · behaviour · quantities · concepts · sentence. */
const line = (set: KnowledgeSet) =>
  set.statements
    .map((one) =>
      [
        where(set, one.passageId),
        one.kind,
        one.modality,
        one.positive ? '+' : '−',
        one.behaviour.join(' '),
        one.quantities.map((q) => `${q.value}${q.unit}`).join(' '),
        one.concepts.map((c) => `${c.conceptId.slice(8)}:${c.role}`).join(' '),
        one.sentence,
      ].join(' · '),
    )
    .sort(byCodeUnits);

describe('the text extractors over the §2 examples', () => {
  const set = project(TEXT_ITEMS, EXTRACTORS, []);

  it('proposes concepts from components, labels and epics', () => {
    expect(
      set.concepts.map((concept) => `${concept.id} ${concept.origins}`),
    ).toEqual([
      'concept:3ds label',
      'concept:amex label',
      'concept:checkout epic',
      'concept:payment-receipt label',
      'concept:policy-email label',
      'concept:refund label',
      'concept:travel-protection component',
    ]);
  });

  it('gives every passage its status from where it lives', () => {
    const releases = fixtureReleases(TEXT_ITEMS);
    expect(
      set.passages
        .map(
          (one) =>
            `${where(set, one.id)} · ${passageStatus(one, releases)} · ${one.headingPath.join(' › ')}`,
        )
        .sort(byCodeUnits),
    ).toEqual([
      'PAY-1 summary · planned · ',
      'PAY-7 description/1.0 · shipped · Acceptance criteria',
      'PAY-7 description/2/row1 · shipped · Acceptance criteria',
      'PAY-7 description/2/row2 · shipped · Acceptance criteria',
      'PAY-7 description/3/0 · shipped · Acceptance criteria',
      'PAY-7 description/6.0 · shipped · Out of scope',
      'PAY-7 summary · shipped · ',
      'PAY-7#comment/10020 body/0 · discussed · ',
      'PAY-7#comment/10020 body/1 · discussed · ',
      'PAY-7#comment/10020 body/2 · discussed · ',
      'PAY-7#comment/10020 body/3 · discussed · ',
      'PAY-7#comment/10021 body/0.0 · discussed · Decision',
      'PAY-7#comment/10021 body/1/0 · discussed · ',
      'TRV-52 description/0 · shipped · ',
      'TRV-52 description/2.0 · shipped · Acceptance criteria',
      'TRV-52 description/2.1 · shipped · Acceptance criteria',
      'TRV-52 description/4.0 · shipped · Out of scope',
      'TRV-52 summary · shipped · ',
      'TRV-52#comment/10012 body/0 · discussed · ',
      'TRV-52#comment/10012 body/1 · discussed · ',
      'TRV-55 description/1.0 · planned · Rules',
      'TRV-55 description/1.1 · planned · Rules',
      'TRV-55 description/1.1.0 · planned · Rules',
      'TRV-55 description/1.1.1 · planned · Rules',
      'TRV-55 summary · planned · ',
      'TRV-61 description/1.0 · planned · Acceptance criteria',
      'TRV-61 description/2 · planned · Acceptance criteria',
      'TRV-61 description/3 · planned · Acceptance criteria',
      'TRV-61 summary · planned · ',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#consequences/0.0 · does · 7. Payment receipt only for travel protection › Consequences',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#consequences/0.0.0 · does · 7. Payment receipt only for travel protection › Consequences',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#consequences/0.1 · does · 7. Payment receipt only for travel protection › Consequences',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#context/0 · does · 7. Payment receipt only for travel protection › Context',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#decision/0 · does · 7. Payment receipt only for travel protection › Decision',
      'git:relay-web@4f00d12 message · pending · ',
    ]);
  });

  it('finds exactly these statements, with their frames', () => {
    expect(line(set)).toEqual([
      'PAY-7 description/1.0 · behaviour · must · + ·  ·  · 3ds:object amex:subject · Amex cards must go through 3DS.',
      'PAY-7 description/2/row1 · behaviour · does · + · require ·  · 3ds:subject · Brand: Visa · 3DS: required',
      'PAY-7 description/2/row2 · behaviour · does · + · require ·  · 3ds:subject amex:subject · Brand: Amex · 3DS: required',
      'PAY-7 description/3/0 · behaviour · does · + · retry · 2x · 3ds:object · Retry the 3DS challenge at most twice.',
      'PAY-7 description/6.0 · behaviour · does · − · show ·  · 3ds:object · Showing the 3DS logo on the receipt.',
      'PAY-7#comment/10021 body/0.0 · decision · does · + ·  ·  · 3ds:subject amex:subject · Amex goes through 3DS from 2.3.2',
      'PAY-7#comment/10021 body/1/0 · behaviour · will · + · require ·  · 3ds:object amex:subject · Amex will require 3DS for every card.',
      'TRV-52 description/0 · behaviour · does · + · offer ·  · travel-protection:object · Offer travel protection as an add-on when booking.',
      'TRV-52 description/2.0 · behaviour · does · − · receive ·  · payment-receipt:object travel-protection:object · The customer receives the payment receipt; no separate travel protection email.',
      'TRV-52 description/2.1 · behaviour · must · + ·  · 4% · travel-protection:subject · Travel protection must cost 4% of the booking.',
      'TRV-52 description/4.0 · behaviour · does · − · send ·  · policy-email:object · Sending the policy email to the insurer.',
      'TRV-52 summary · behaviour · does · + · sell ·  · checkout:object travel-protection:object · Sell travel protection at checkout',
      'TRV-52#comment/10012 body/0 · behaviour · does · + · require ·  · policy-email:object · The insurer requires a policy email.',
      'TRV-52#comment/10012 body/1 · decision · does · + · keep ·  · payment-receipt:object · Decision: we keep the payment receipt only until 2.5.0.',
      'TRV-55 description/1.0 · behaviour · does · + · issue · 14day · refund:subject · Refunds are issued within 14 days.',
      'TRV-55 description/1.1.0 · behaviour · does · + · cancel refund ·  ·  · Cancelled bookings are refunded in full.',
      'TRV-55 description/1.1.1 · behaviour · does · + · refund · 20EUR ·  · Changed bookings are refunded €20 less.',
      'TRV-55 summary · behaviour · does · + · refund ·  · refund:object travel-protection:object · Refund travel protection',
      'TRV-61 description/1.0 · behaviour · should · + · receive ·  · policy-email:object · After purchase, the customer should receive a policy email.',
      'TRV-61 description/2 · scenario · does · + · receive · 5min · policy-email:object travel-protection:subject · Given a booking with travel protection\nWhen the payment succeeds\nThen the customer receives the policy email within 5 minutes',
      'TRV-61 summary · behaviour · does · + · send ·  · policy-email:object travel-protection:object · Send the travel protection policy email',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#consequences/0.0 · behaviour · must · + ·  ·  · payment-receipt:object · The policy must be linked from the payment receipt.',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#consequences/0.0.0 · behaviour · does · + · issue · 14day · refund:subject · Refunds are issued within 14 days.',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#decision/0 · decision · does · − · send ·  · payment-receipt:object travel-protection:object · We send the payment receipt and no separate travel protection email.',
      'git:relay-web@4f00d12 message · behaviour · does · + · require ·  · 3ds:object amex:subject · Amex payments now require a 3DS challenge before the booking is confirmed.',
      'git:relay-web@4f00d12 message · behaviour · does · + · send ·  · 3ds:object amex:object · Send Amex cards through 3DS',
    ]);
  });

  it('makes no statement of questions, greetings, code or links', () => {
    const chatter = set.passages.filter(
      (one) =>
        one.itemId === 'jira:PAY-7#comment/10020' || one.text.endsWith('?'),
    );
    expect(chatter.map((one) => one.text).sort(byCodeUnits)).toEqual([
      'Can we drop Amex 3DS for small amounts?',
      'Hi Liam, thanks for the quick fix!',
      'See https://wiki.example.com/payments/must-send-3ds for details.',
      'Should we send the policy email from the insurer’s domain?',
      "const amex = { must: true, send: '3ds' };",
    ]);
    const ids = new Set(chatter.map((one) => one.id));
    expect(set.statements.filter((one) => ids.has(one.passageId))).toEqual([]);
    // A link's words name nothing either.
    const link = chatter.find((one) => one.text.includes('https://'))!;
    expect(set.mentions.filter((one) => one.passageId === link.id)).toEqual([]);
  });

  it('reads hostile text in linear time', () => {
    const hostile = [
      '<a'.repeat(20_000),
      '[['.repeat(20_000),
      '1.1.1,'.repeat(10_000),
      'http://'.repeat(10_000),
      'given when '.repeat(5_000),
      'travel '.repeat(20_000),
    ].join('\n\n');
    const items = [
      issue({
        key: 'PAY-99',
        summary: 'Hostile',
        description: doc(p(hostile)),
      }),
      { ...ADR, content: { ...ADR.content, text: hostile } },
    ];
    const started = performance.now();
    project(items, EXTRACTORS, []);
    expect(performance.now() - started).toBeLessThan(3_000);
  });

  it('is the same whatever order the log comes in', () => {
    const reversed = project([...TEXT_ITEMS].reverse(), EXTRACTORS, []);
    expect(knowledgeHash(reversed)).toBe(knowledgeHash(set));
  });
});
