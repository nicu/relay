import { describe, expect, it } from 'vitest';
import {
  FIXTURE_EXTRACTORS,
  FIXTURE_ITEMS,
  doc,
  fixtureReleases,
  issue,
  p,
} from '../../test/knowledge/fixture';
import { buildGlossary, conceptKey } from './concepts';
import { canonicalJson, stableHash } from './hash';
import {
  ExtractorError,
  knowledgeHash,
  project,
  projectionInputs,
} from './project';
import { passageStatus } from './status';
import type { Correction, Extractors, Passage } from './types';

const correction = (
  id: string,
  at: number,
  body: Correction['body'],
): Correction => ({
  id,
  at,
  by: 'acc-sofia',
  body,
});

describe('the fixture projection', () => {
  const set = project(FIXTURE_ITEMS, FIXTURE_EXTRACTORS, []);

  it('matches its golden file', async () => {
    await expect(JSON.stringify(set, null, 2) + '\n').toMatchFileSnapshot(
      '../../test/knowledge/fixture.golden.json',
    );
  });

  it('finds concepts from components, labels and code, with the code path', () => {
    expect(
      set.concepts.map((concept) => [
        concept.id,
        concept.state,
        concept.origins,
      ]),
    ).toEqual([
      ['concept:3ds', 'proposed', ['label']],
      ['concept:travel-protection', 'proposed', ['component', 'identifier']],
    ]);
    expect(set.concepts[1].paths).toEqual([
      'relay-web:src/travel/TravelProtectionService.ts',
    ]);
  });

  it('gives each passage the state it is decided from', () => {
    const releases = fixtureReleases();
    const status = (itemId: string, locator: string) => {
      const passage = set.passages.find(
        (one) => one.itemId === itemId && one.locator === locator,
      ) as Passage;
      return passageStatus(passage, releases);
    };
    expect(status('jira:TRV-52', 'description/2.0')).toBe('shipped');
    expect(status('jira:TRV-52#comment/10012', 'body/0')).toBe('discussed');
    expect(status('jira:TRV-61', 'description/1.0')).toBe('planned');
    expect(status('jira:TRV-48', 'description/0')).toBe('rejected');
    expect(status('git:relay-web@9c1d2e0', 'message')).toBe('shipped');
  });

  it('keeps statements verbatim, tied to their concepts', () => {
    const receipt = set.statements.find((one) =>
      one.sentence.includes('payment receipt'),
    );
    expect(receipt).toMatchObject({
      sentence: 'The customer receives the payment receipt;',
      modality: 'does',
      concepts: [],
    });
    const price = set.statements.find((one) => one.sentence.includes('4%'));
    expect(price).toMatchObject({
      modality: 'must',
      positive: true,
      quantities: [{ value: 4, unit: '%', text: '4%' }],
      concepts: [{ conceptId: 'concept:travel-protection', role: 'subject' }],
    });
  });

  it('ties code evidence to the concept its class names', () => {
    expect(set.code).toEqual([
      expect.objectContaining({
        kind: 'call',
        detail: 'sendPaymentReceipt',
        symbol: 'TravelProtectionService.complete',
        line: 3,
        conceptIds: ['concept:travel-protection'],
      }),
    ]);
  });
});

describe('determinism', () => {
  it('gives the same set whatever order the log and extractors come in', () => {
    const reversed: Extractors = {
      items: [...FIXTURE_EXTRACTORS.items].reverse(),
      passages: [...FIXTURE_EXTRACTORS.passages].reverse(),
      code: [...FIXTURE_EXTRACTORS.code].reverse(),
    };
    expect(
      knowledgeHash(project([...FIXTURE_ITEMS].reverse(), reversed, [])),
    ).toBe(knowledgeHash(project(FIXTURE_ITEMS, FIXTURE_EXTRACTORS, [])));
  });

  it('names passages by item and place, so an edit elsewhere keeps their ids', () => {
    const before = project(FIXTURE_ITEMS, FIXTURE_EXTRACTORS, []);
    const edited = FIXTURE_ITEMS.map((item) =>
      item.id === 'jira:TRV-48'
        ? issue({ key: 'TRV-48', summary: 'Bundled, renamed' })
        : item,
    );
    const after = project(edited, FIXTURE_EXTRACTORS, []);
    const ids = (set: typeof before) =>
      set.passages
        .filter((one) => one.itemId === 'jira:TRV-52')
        .map((one) => one.id);
    expect(ids(after)).toEqual(ids(before));
  });

  it('changes the inputs hash when an extractor version changes', () => {
    const bumped: Extractors = {
      ...FIXTURE_EXTRACTORS,
      passages: FIXTURE_EXTRACTORS.passages.map((one) => ({
        ...one,
        version: one.version + 1,
      })),
    };
    expect(projectionInputs(FIXTURE_ITEMS, bumped, []).extractorsHash).not.toBe(
      projectionInputs(FIXTURE_ITEMS, FIXTURE_EXTRACTORS, []).extractorsHash,
    );
  });

  it('refuses a statement that is not its passage’s words', () => {
    const lying: Extractors = {
      ...FIXTURE_EXTRACTORS,
      passages: [
        {
          id: 'lying',
          version: 1,
          extract: (passage) => ({
            statements: [
              {
                sentence: 'Something else entirely',
                start: 0,
                end: Math.min(5, passage.text.length),
                kind: 'behaviour',
                modality: 'does',
                positive: true,
                behaviour: [],
                quantities: [],
                concepts: [],
              },
            ],
          }),
        },
      ],
    };
    expect(() => project(FIXTURE_ITEMS, lying, [])).toThrow(ExtractorError);
  });
});

describe('corrections', () => {
  it('apply in order and keep the concept id through a rename', () => {
    const set = project(FIXTURE_ITEMS, FIXTURE_EXTRACTORS, [
      correction('c1', 1, {
        kind: 'concept.accept',
        concept: 'concept:travel-protection',
      }),
      correction('c2', 2, {
        kind: 'concept.rename',
        concept: 'concept:travel-protection',
        name: 'Travel insurance',
      }),
      correction('c3', 3, {
        kind: 'concept.alias',
        concept: 'concept:travel-protection',
        alias: 'insurance add-on',
      }),
    ]);
    expect(
      set.concepts.find((one) => one.id === 'concept:travel-protection'),
    ).toMatchObject({
      name: 'Travel insurance',
      state: 'accepted',
      aliases: ['Travel Protection', 'Travel protection', 'insurance add-on'],
    });
  });

  it('drop a rejected concept from mentions, statements and code', () => {
    const set = project(FIXTURE_ITEMS, FIXTURE_EXTRACTORS, [
      correction('c1', 1, {
        kind: 'concept.reject',
        concept: 'concept:travel-protection',
      }),
    ]);
    const all = canonicalJson([set.mentions, set.statements, set.code]);
    expect(all).not.toContain('concept:travel-protection');
  });

  it('send corrections of a merged concept to the one it went into', () => {
    const glossary = buildGlossary(
      [
        { itemId: 'jira:A-1', candidate: { name: '3DS', origin: 'label' } },
        {
          itemId: 'jira:A-2',
          candidate: { name: '3-D Secure', origin: 'component' },
        },
      ],
      [
        correction('m', 1, {
          kind: 'concept.merge',
          from: 'concept:3-d-secure',
          into: 'concept:3ds',
        }),
        correction('a', 2, {
          kind: 'concept.alias',
          concept: 'concept:3-d-secure',
          alias: '3DS2',
        }),
      ],
    );
    expect(glossary.concepts).toHaveLength(1);
    expect(glossary.byTerm('3-D Secure')?.id).toBe('concept:3ds');
    expect(glossary.byTerm('3ds2')?.id).toBe('concept:3ds');
  });

  it('propose a phrase only once two origins agree on it', () => {
    const glossary = buildGlossary(
      [
        {
          itemId: 'jira:A-1',
          candidate: { name: 'payment receipt', origin: 'phrase' },
        },
        {
          itemId: 'jira:A-2',
          candidate: { name: 'refund window', origin: 'phrase' },
        },
        {
          itemId: 'git:x#HEAD/src/PaymentReceipt.ts',
          candidate: { name: 'Payment Receipt', origin: 'identifier' },
        },
      ],
      [],
    );
    expect(glossary.concepts.map((one) => one.id)).toEqual([
      'concept:payment-receipt',
    ]);
  });
});

describe('keys and hashes', () => {
  it('fold names for matching', () => {
    expect(conceptKey('3-D Secure')).toBe('3-d-secure');
    expect(conceptKey('  Café  Crème ')).toBe('cafe-creme');
  });

  it('hash equal values equally, whatever their key order', () => {
    expect(
      canonicalJson({ b: 1, a: { d: [1, { f: 2, e: 1 }], c: undefined } }),
    ).toBe('{"a":{"d":[1,{"e":1,"f":2}]},"b":1}');
    expect(stableHash('a')).toHaveLength(28);
    expect(stableHash('a')).not.toBe(stableHash('b'));
  });

  it('take an issue with no description as just its summary', () => {
    const set = project(
      [issue({ key: 'X-1', summary: 'Alone', description: doc(p('')) })],
      FIXTURE_EXTRACTORS,
      [],
    );
    expect(set.passages.map((one) => one.locator)).toEqual(['summary']);
  });
});
