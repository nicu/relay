import { describe, expect, it } from 'vitest';
import { issue } from '../../../test/knowledge/fixture';
import { doc, p } from '../../../test/knowledge/text/adf';
import { ADR, TEXT_ITEMS } from '../../../test/knowledge/text/items';
import { byCodeUnits } from '../hash';
import { knowledgeHash, project } from '../project';
import type { KnowledgeSet } from '../types';
import { TEXT_EXTRACTORS } from '.';

const where = (set: KnowledgeSet, passageId: string) => {
  const passage = set.passages.find((one) => one.id === passageId)!;
  return `${passage.itemId.replace(/^jira:/, '')} ${passage.locator}`;
};

describe('the text extractors over the §2 examples', () => {
  const set = project(TEXT_ITEMS, TEXT_EXTRACTORS);

  it('splits issues, comments, commits and docs into passages, under their headings', () => {
    expect(
      set.passages
        .map((one) => `${where(set, one.id)} · ${one.headingPath.join(' › ')}`)
        .sort(byCodeUnits),
    ).toEqual([
      'PAY-1 summary · ',
      'PAY-7 description/1.0 · Acceptance criteria',
      'PAY-7 description/2/row1 · Acceptance criteria',
      'PAY-7 description/2/row2 · Acceptance criteria',
      'PAY-7 description/3/0 · Acceptance criteria',
      'PAY-7 description/6.0 · Out of scope',
      'PAY-7 summary · ',
      'PAY-7#comment/10020 body/0 · ',
      'PAY-7#comment/10020 body/1 · ',
      'PAY-7#comment/10020 body/2 · ',
      'PAY-7#comment/10020 body/3 · ',
      'PAY-7#comment/10021 body/0.0 · Decision',
      'PAY-7#comment/10021 body/1/0 · ',
      'TRV-52 description/0 · ',
      'TRV-52 description/2.0 · Acceptance criteria',
      'TRV-52 description/2.1 · Acceptance criteria',
      'TRV-52 description/4.0 · Out of scope',
      'TRV-52 summary · ',
      'TRV-52#comment/10012 body/0 · ',
      'TRV-52#comment/10012 body/1 · ',
      'TRV-55 description/1.0 · Rules',
      'TRV-55 description/1.1 · Rules',
      'TRV-55 description/1.1.0 · Rules',
      'TRV-55 description/1.1.1 · Rules',
      'TRV-55 summary · ',
      'TRV-61 description/1.0 · Acceptance criteria',
      'TRV-61 description/2 · Acceptance criteria',
      'TRV-61 description/3 · Acceptance criteria',
      'TRV-61 summary · ',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#consequences/0.0 · 7. Payment receipt only for travel protection › Consequences',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#consequences/0.0.0 · 7. Payment receipt only for travel protection › Consequences',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#consequences/0.1 · 7. Payment receipt only for travel protection › Consequences',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#context/0 · 7. Payment receipt only for travel protection › Context',
      'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md docs/adr/0007-payment-receipt-only.md#decision/0 · 7. Payment receipt only for travel protection › Decision',
      'git:relay-web@4f00d12 message · ',
    ]);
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
    project(items, TEXT_EXTRACTORS);
    expect(performance.now() - started).toBeLessThan(3_000);
  });

  it('is the same whatever order the log comes in', () => {
    const reversed = project([...TEXT_ITEMS].reverse(), TEXT_EXTRACTORS);
    expect(knowledgeHash(reversed)).toBe(knowledgeHash(set));
  });
});
