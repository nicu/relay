// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import {
  FIXTURE_EXTRACTORS,
  FIXTURE_ITEMS,
} from '../../../test/knowledge/fixture';
import {
  createKnowledgeRepository,
  searchExpression,
} from '../../db/knowledge';
import { createKnowledgeIndexer } from '../../knowledge/indexer';
import { createKnowledgeQueries } from '../knowledge-queries';

const NOW = Date.parse('2026-11-04T10:00:00Z');

/** The fixture's items through the indexer, on the real schema. */
function setup(index = true) {
  const db = testDatabase();
  const repository = createKnowledgeRepository(db);
  const indexer = createKnowledgeIndexer({
    repository,
    extractors: FIXTURE_EXTRACTORS,
    now: () => NOW,
  });
  repository.appendItems(FIXTURE_ITEMS, NOW);
  if (index) indexer.run();
  const queries = createKnowledgeQueries({ repository, now: () => NOW });
  return { db, repository, indexer, queries };
}

describe('product knowledge’s queries', () => {
  it('list the concepts the index found, with counts', () => {
    const { queries } = setup();
    const { data, syncedAt } = queries.knowledgeConcepts({});
    expect(data.map((one) => [one.id, one.state])).toEqual([
      ['concept:3ds', 'proposed'],
      ['concept:travel-protection', 'proposed'],
    ]);
    expect(data[1].counts).toMatchObject({ shipped: 1, code: 1 });
    expect(syncedAt).toBe(NOW);
  });

  it('answer a question from the stored projection, with BM25 hits, the same every time', () => {
    const { queries } = setup();
    const question = 'How much does travel protection cost?';
    const first = queries.knowledgeAsk({ question }).data;
    expect(first.result).toBe('answered');
    expect(first.lead[0].text).toBe(
      '“Travel protection must cost 4% of the booking.” (TRV-52, Done, in 2.2.0).',
    );
    expect(first.searched).toEqual({
      projects: ['PAY', 'TRV'],
      issues: 4,
      repos: [{ name: 'relay-web', rev: 'HEAD' }],
      passages: expect.any(Number),
    });
    const again = queries.knowledgeAsk({ question }).data;
    expect(again).toEqual(first);
    expect(again.id).toBe(first.id);
  });

  it('find passages by BM25 for the words, kept to those on the concepts', () => {
    const { queries } = setup();
    const answer = queries.knowledgeAsk({
      question: 'Does travel protection send a policy email?',
    }).data;
    const quotes = answer.groups.flatMap((group) =>
      group.items.map((one) => one.quote),
    );
    expect(quotes).toContain('Send the travel protection policy email');
    // About a policy email, but not about travel protection by any name it uses.
    expect(quotes).not.toContain(
      'The insurer requires a policy email. Follow-up in TRV-61.',
    );
  });

  it('take any text as a question: FTS syntax in it is only words', () => {
    const { queries } = setup();
    for (const question of [
      '"NEAR(email* OR',
      'travel AND protection NOT -',
      '"',
      '***',
    ]) {
      expect(() => queries.knowledgeAsk({ question })).not.toThrow();
    }
    expect(searchExpression(['say "hi"', '  ', '*'])).toBe('"say ""hi"""');
    expect(searchExpression([])).toBeNull();
  });

  it('serve the concept page, history, evidence, discussion and conflicts', () => {
    const { queries } = setup();
    const page = queries.knowledgeConcept({
      id: 'concept:travel-protection',
    }).data!;
    expect(page.now[0].statements.map((one) => one.sentence)).toEqual([
      'Travel protection must cost 4% of the booking.',
    ]);
    expect(page.code.map((one) => one.text)).toEqual([
      'calls sendPaymentReceipt()',
    ]);
    const evidence = queries.knowledgeEvidence({
      id: page.now[0].statements[0].id,
    }).data!;
    expect(evidence.passage?.headingPath).toEqual(['Acceptance criteria']);
    expect(
      queries
        .knowledgeHistory({ id: 'concept:travel-protection' })
        .data.groups.map((one) => one.label),
    ).toEqual(['2.2.0', '2026-06']);
    expect(
      queries.knowledgeDiscussed({ id: 'concept:travel-protection' }).data,
    ).toEqual([]);
    expect(
      queries
        .knowledgeRelease({ project: 'TRV', name: '2.2.0' })
        .data.groups.map((one) => one.label),
    ).toEqual(['2.2.0']);
    expect(queries.knowledgeConflicts({}).data).toEqual([]);
  });

  it('read the new projection after the next index run, and the same one until then', () => {
    const { queries, repository, indexer } = setup();
    let reads = 0;
    const readProjection = repository.readProjection.bind(repository);
    repository.readProjection = () => {
      reads++;
      return readProjection();
    };
    queries.knowledgeConcepts({});
    queries.knowledgeAsk({ question: 'Which brands use 3DS?' });
    expect(reads).toBe(1);
    repository.addCorrection({
      id: 'c1',
      at: 1,
      by: 'acc-sofia',
      body: {
        kind: 'concept.rename',
        concept: 'concept:3ds',
        name: '3-D Secure',
      },
    });
    expect(queries.knowledgeConcepts({}).data.map((one) => one.name)).toEqual([
      '3DS',
      'Travel protection',
    ]);
    indexer.run();
    expect(queries.knowledgeConcepts({}).data.map((one) => one.name)).toEqual([
      '3-D Secure',
      'Travel protection',
    ]);
    expect(reads).toBe(2);
  });

  it('answer with nothing before the first index run', () => {
    const { queries } = setup(false);
    expect(queries.knowledgeConcepts({}).data).toEqual([]);
    expect(queries.knowledgeConcept({ id: 'concept:3ds' }).data).toBeNull();
    expect(
      queries.knowledgeAsk({ question: 'Which brands use 3DS?' }).data.result,
    ).toBe('no-evidence');
  });
});
