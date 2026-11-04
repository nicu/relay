import { describe, expect, it } from 'vitest';
import { demoKnowledge } from '../../test/knowledge/answers';
import { readQuestion, stem, wordOf } from './question';
import type { Concept } from './types';

const NOW = Date.parse('2026-11-04T10:00:00Z');
const { set } = demoKnowledge().build();
const read = (question: string, concepts: readonly Concept[] = set.concepts) =>
  readQuestion(question, { concepts, now: NOW });

describe('reading a question', () => {
  it.each([
    ['Does checkout redirect after 3DS?', 'does'],
    ['How does the payment receipt work?', 'does'],
    ['Do we charge for travel protection?', 'does'],
    ['Should Amex go through 3DS?', 'should'],
    ['Is it required to send a receipt?', 'should'],
    ['Which brands use 3DS?', 'which'],
    ['What cards does checkout support?', 'which'],
    ['When did checkout change?', 'when'],
    ['Who decided the refund window?', 'who'],
    ['What changed in 2.3.2?', 'changes'],
    ['How did checkout change since 2.2.0?', 'changes'],
    ['What do we know about travel protection?', 'about'],
    ['Tell me about 3DS', 'about'],
    ['Why did we choose a 14-day refund window?', 'why'],
    ['When we sell travel protection, does the client get an email?', 'does'],
  ])('reads “%s” as %s', (question, kind) => {
    expect(read(question).kind).toBe(kind);
  });

  it('finds concepts by name and alias, longest first, and keeps the other content words', () => {
    expect(
      read(
        'When we sell travel protection, does the client get an email or only the payment receipt?',
      ),
    ).toEqual({
      kind: 'does',
      concepts: [
        { id: 'concept:payment-receipt', name: 'Payment receipt' },
        { id: 'concept:travel-protection', name: 'Travel protection' },
      ],
      words: ['sell', 'client', 'email'],
    });
    expect(
      read('Is the new checkout behind 3-D Secure?').concepts.map(
        (one) => one.id,
      ),
    ).toEqual(['concept:3ds', 'concept:checkout']);
  });

  it('matches a plural to a singular concept', () => {
    expect(read('Which payment receipts are sent?').concepts).toEqual([
      { id: 'concept:payment-receipt', name: 'Payment receipt' },
    ]);
  });

  it('asks rather than guesses when two concepts fit a term', () => {
    const concepts = [
      ...set.concepts,
      {
        ...set.concepts[0],
        id: 'concept:receipts-team',
        name: 'Receipts team',
        aliases: ['Payment receipt'],
      },
    ];
    const reading = read('Who owns the payment receipt?', concepts);
    expect(reading.concepts).toEqual([]);
    expect(reading.ambiguous).toEqual({
      term: 'payment receipt',
      choices: [
        { id: 'concept:payment-receipt', name: 'Payment receipt' },
        { id: 'concept:receipts-team', name: 'Receipts team' },
      ],
    });
  });

  it('reads a time: a release, a date, a month, since', () => {
    expect(read('Which brands used 3DS in v2.3.0?').asOf).toBe('2.3.0');
    expect(read('Which brands used 3DS as of 2026-09-01?').asOf).toBe(
      '2026-09-01',
    );
    expect(read('Which brands used 3DS before June?').asOf).toBe('2026-06-01');
    expect(read('Which brands used 3DS in December?').asOf).toBe('2025-12-31');
    expect(read('What changed since release-2.2.0?')).toMatchObject({
      kind: 'changes',
      since: '2.2.0',
    });
    expect(read('Does checkout redirect now?').asOf).toBeUndefined();
    expect(read('Which brands used 3DS in v2.3.0?').words).toEqual([
      'brand',
      'used',
    ]);
  });

  it('is the same whatever the clock, but for month names', () => {
    const later = readQuestion('Which brands use 3DS?', {
      concepts: set.concepts,
      now: NOW + 1e10,
    });
    expect(later).toEqual(read('Which brands use 3DS?'));
  });
});

describe('words', () => {
  it('shows plurals singular, and matches inflections by stem', () => {
    expect(['brands', 'users', 'policies', 'sent'].map(wordOf)).toEqual([
      'brand',
      'user',
      'policy',
      'send',
    ]);
    expect(new Set(['receives', 'received', 'receive'].map(stem)).size).toBe(1);
    expect(new Set(['rolled', 'roll', 'rolls'].map(stem)).size).toBe(1);
  });
});
