import { describe, expect, it } from 'vitest';
import { buildGlossary } from '../concepts';
import type { ConceptCandidate, Correction } from '../types';
import { findMentions } from './mentions';

const glossary = (names: string[], corrections: Correction['body'][] = []) =>
  buildGlossary(
    names.map((name) => ({
      itemId: 'jira:PAY-1',
      candidate: { name, origin: 'label' } satisfies ConceptCandidate,
    })),
    corrections.map((body, at) => ({
      id: `c${at}`,
      at,
      by: 'acc-sofia',
      body,
    })),
  );

/** Each mention as `concept:words`, the words cut from the text by its offsets. */
const found = (text: string, terms: ReturnType<typeof glossary>) =>
  findMentions(text, terms).map(
    (one) => `${one.conceptId.slice(8)}:${text.slice(one.start, one.end)}`,
  );

describe('mentions', () => {
  const terms = glossary(
    ['Travel protection', '3DS', 'Amex', 'Payment receipt', 'Café', 'Payment'],
    [{ kind: 'concept.alias', concept: 'concept:3ds', alias: '3-D Secure' }],
  );

  it('matches names and aliases in any case, diacritics folded, on word boundaries', () => {
    expect(
      found(
        'TRAVEL PROTECTION via 3-d secure, not 3DS2; the cafe and the Café.',
        terms,
      ),
    ).toEqual([
      'travel-protection:TRAVEL PROTECTION',
      '3ds:3-d secure',
      'cafe:cafe',
      'cafe:Café',
    ]);
  });

  it('allows a trailing plural', () => {
    expect(found('Amex cards and two payment receipts.', terms)).toEqual([
      'amex:Amex',
      'payment-receipt:payment receipts',
    ]);
  });

  it('takes the longest match, and never overlaps', () => {
    expect(found('The payment receipt, then the payment.', terms)).toEqual([
      'payment-receipt:payment receipt',
      'payment:payment',
    ]);
  });

  it('points at the original text when folding changes its length', () => {
    const text = 'ﬁne: Ｃａｆé and travel  protection';
    expect(found(text, terms)).toEqual([
      'cafe:Ｃａｆé',
      'travel-protection:travel  protection',
    ]);
  });

  it('ignores rejected concepts and links', () => {
    const rejected = glossary(
      ['Amex'],
      [{ kind: 'concept.reject', concept: 'concept:amex' }],
    );
    expect(found('Amex', rejected)).toEqual([]);
    expect(found('See https://example.com/amex for Amex.', terms)).toEqual([
      'amex:Amex',
    ]);
  });
});
