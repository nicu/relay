import { describe, expect, it } from 'vitest';
import { buildGlossary } from '../concepts';
import type { Passage, PassageKind } from '../types';
import { isWholeUnit, quantities, statements } from './statements';

const glossary = buildGlossary(
  ['Travel protection', '3DS', 'Amex', 'Checkout', 'Payment receipt'].map(
    (name) => ({ itemId: 'jira:PAY-1', candidate: { name, origin: 'label' } }),
  ),
  [],
);

const passage = (
  text: string,
  {
    locator = 'description/0',
    kind = 'spec',
    headingPath = [],
  }: { locator?: string; kind?: PassageKind; headingPath?: string[] } = {},
): Passage => ({
  id: 'passage:1',
  itemId: 'jira:PAY-7',
  locator,
  kind,
  headingPath,
  text,
  author: null,
  writtenAt: 0,
  context: {},
});

const read = (...args: Parameters<typeof passage>) =>
  statements.extract(passage(...args), glossary).statements ?? [];
const sentences = (...args: Parameters<typeof passage>) =>
  read(...args).map((one) => one.sentence);
const frame = (...args: Parameters<typeof passage>) =>
  read(...args).map((one) => [one.kind, one.modality, one.positive]);

describe('statements', () => {
  it('keeps each sentence verbatim, at its place in the passage', () => {
    const text =
      '  Amex cards must go through 3DS.   Visa may skip 3DS.\nThanks!  ';
    const found = read(text);
    expect(found.map((one) => one.sentence)).toEqual([
      'Amex cards must go through 3DS.',
      'Visa may skip 3DS.',
    ]);
    for (const one of found) {
      expect(text.slice(one.start, one.end)).toBe(one.sentence);
    }
  });

  it('reads a list item, a table row or a summary as one unit', () => {
    const text = 'Amex must use 3DS. Visa too.';
    expect(sentences(text, { locator: 'description/2.0' })).toEqual([text]);
    expect(sentences(text, { locator: 'description/2' })).toEqual([
      'Amex must use 3DS.',
    ]);
    expect(isWholeUnit({ kind: 'spec', locator: 'description/4/row1' })).toBe(
      true,
    );
    expect(isWholeUnit({ kind: 'summary', locator: 'summary' })).toBe(true);
    expect(isWholeUnit({ kind: 'doc', locator: 'README.md#brands/0.1' })).toBe(
      true,
    );
    expect(isWholeUnit({ kind: 'doc', locator: 'README.md#brands/3' })).toBe(
      false,
    );
  });

  it('reads the modality, the strongest one winning', () => {
    const cases: [string, string][] = [
      ['Amex shall use 3DS.', 'must'],
      ['Amex has to use 3DS.', 'must'],
      ['Amex needs to use 3DS.', 'must'],
      ['Amex is required to use 3DS.', 'must'],
      ['Amex always uses 3DS.', 'must'],
      ['Amex should use 3DS.', 'should'],
      ['Amex will use 3DS.', 'will'],
      ['Amex can use 3DS.', 'may'],
      ['Amex could use 3DS.', 'may'],
      ['Amex uses 3DS.', 'does'],
      ['Only Amex uses 3DS.', 'does'],
      ['Amex can use 3DS and must retry it.', 'must'],
    ];
    expect(cases.map(([text]) => [text, read(text)[0]?.modality])).toEqual(
      cases,
    );
  });

  it('reads the polarity of the clause, not of a condition', () => {
    expect(frame("Amex cards can't skip 3DS.")).toEqual([
      ['behaviour', 'may', false],
    ]);
    expect(frame('Amex never shows the 3DS logo.')).toEqual([
      ['behaviour', 'must', false],
    ]);
    expect(
      frame('If the card is not enrolled, Amex must block the payment.'),
    ).toEqual([['behaviour', 'must', true]]);
    expect(
      frame(
        'Checkout sends the payment receipt, but no travel protection email.',
      ),
    ).toEqual([['behaviour', 'does', false]]);
  });

  it('flips polarity under Out of scope and Non-goals', () => {
    expect(
      frame('Sending a 3DS email.', {
        locator: 'description/4.0',
        headingPath: ['Out of scope'],
      }),
    ).toEqual([['behaviour', 'does', false]]);
    expect(
      frame('Checkout never shows the 3DS logo.', {
        headingPath: ['2. Non-goals'],
      }),
    ).toEqual([['behaviour', 'must', true]]);
  });

  it('needs a concept, or a requirements heading, besides a modal or behaviour verb', () => {
    expect(sentences('We should send it soon.')).toEqual([]);
    expect(
      sentences('We should send it soon.', { headingPath: ['Business rules'] }),
    ).toEqual(['We should send it soon.']);
    expect(sentences('Amex is a card brand.')).toEqual([]);
  });

  it('lemmatises behaviour words, phrasal verbs too', () => {
    expect(
      read(
        'We rolled out the new checkout to 100% and stopped sending receipts.',
      )[0].behaviour,
    ).toEqual(['roll out', 'send', 'stop']);
    // A noun isn't a behaviour: `a refund`, `the travel protection email`.
    expect(
      read('Checkout must show a refund and the travel protection email.')[0]
        .behaviour,
    ).toEqual(['show']);
  });

  it('tells subjects from objects by the main verb', () => {
    expect(read('Amex cards must go through 3DS.')[0].concepts).toEqual([
      { conceptId: 'concept:amex', role: 'subject' },
      { conceptId: 'concept:3ds', role: 'object' },
    ]);
  });

  it('finds decisions', () => {
    expect(
      frame('Decision: Amex goes through 3DS.', {
        kind: 'comment',
        locator: 'body/0',
      }),
    ).toEqual([['decision', 'does', true]]);
    expect(
      frame('We use 3DS for Amex.', {
        kind: 'doc',
        locator: 'docs/adr/0003.md#decision/0',
        headingPath: ['3. Use 3DS', 'Decision'],
      }),
    ).toEqual([['decision', 'does', true]]);
  });

  it('reads Given … When … Then as one scenario', () => {
    const text =
      'Before. Given an Amex card. When the customer pays at checkout. Then 3DS is shown. And the payment waits. Thanks.';
    const found = read(text);
    expect(found.map((one) => [one.kind, one.sentence])).toEqual([
      [
        'scenario',
        'Given an Amex card. When the customer pays at checkout. Then 3DS is shown. And the payment waits.',
      ],
    ]);
    expect(found[0].concepts).toEqual([
      { conceptId: 'concept:amex', role: 'subject' },
      { conceptId: 'concept:checkout', role: 'subject' },
      { conceptId: 'concept:3ds', role: 'object' },
    ]);
    expect(
      frame('Given no 3DS, when Amex pays, then the payment is blocked', {
        locator: 'description/1.0',
      }),
    ).toEqual([['scenario', 'does', true]]);
  });

  it('makes no statement of questions, greetings, code or links', () => {
    for (const text of [
      'Should we send an email for travel protection?',
      'Hi Sofia, thanks for the travel protection update!',
      "const amex = { must: true, send: '3ds' };",
      'Read https://example.com/amex/must-send-3ds first.',
    ]) {
      expect(sentences(text, { headingPath: ['Acceptance criteria'] })).toEqual(
        [],
      );
    }
  });

  it('gives the same statements every time', () => {
    const text =
      'Amex cards must go through 3DS. Travel protection must cost 4%.';
    expect(read(text)).toEqual(read(text));
  });
});

describe('quantities', () => {
  it('reads numbers with units, normalised', () => {
    expect(
      quantities(
        'Within 14 working days, 4%, 20 s, 250ms, 3 seconds, 5 min, 2 h, 1 week, 6 months, €20, 20 EUR, $5, £3.50, 2 times, twice, 3x and 1,240 issues.',
      ).map((one) => [one.value, one.unit, one.text]),
    ).toEqual([
      [14, 'day', '14 working days'],
      [4, '%', '4%'],
      [20, 's', '20 s'],
      [250, 'ms', '250ms'],
      [3, 's', '3 seconds'],
      [5, 'min', '5 min'],
      [2, 'h', '2 h'],
      [1, 'week', '1 week'],
      [6, 'month', '6 months'],
      [20, 'EUR', '€20'],
      [20, 'EUR', '20 EUR'],
      [5, 'USD', '$5'],
      [3.5, 'GBP', '£3.50'],
      [2, 'x', '2 times'],
      [2, 'x', 'twice'],
      [3, 'x', '3x'],
      [1240, '', '1,240'],
    ]);
  });

  it('skips versions, keys and names with digits', () => {
    expect(quantities('Ship 2.5.0 with TRV-61, 3DS and v2.')).toEqual([]);
  });
});
