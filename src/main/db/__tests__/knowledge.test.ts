// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { knowledgeHash, project } from '../../../shared/knowledge/project';
import type { Extractors } from '../../../shared/knowledge/types';
import { testDatabase } from '../../../test/db';
import {
  FIXTURE_EXTRACTORS,
  FIXTURE_ITEMS,
  issue,
} from '../../../test/knowledge/fixture';
import { createKnowledgeIndexer } from '../../knowledge/indexer';
import { createKnowledgeRepository } from '../knowledge';

function setup(extractors: Extractors = FIXTURE_EXTRACTORS) {
  const db = testDatabase();
  const repository = createKnowledgeRepository(db);
  let clock = 1000;
  const indexer = createKnowledgeIndexer({
    repository,
    extractors,
    now: () => clock++,
  });
  return { db, repository, indexer };
}

describe('the knowledge log', () => {
  it('appends a version only when an item changes', () => {
    const { repository } = setup();
    expect(repository.appendItems(FIXTURE_ITEMS, 1)).toBe(FIXTURE_ITEMS.length);
    expect(repository.appendItems(FIXTURE_ITEMS, 2)).toBe(0);

    const renamed = issue({ key: 'TRV-48', summary: 'Bundle it after all' });
    expect(repository.appendItems([renamed], 3)).toBe(1);
    expect(
      repository
        .itemVersions('jira:TRV-48')
        .map((one) => [one.version, one.ingestedAt]),
    ).toEqual([
      [1, 1],
      [2, 3],
    ]);
    const latest = repository
      .latestItems()
      .find((item) => item.id === 'jira:TRV-48');
    expect(latest).toEqual(renamed);
  });
});

describe('an index run', () => {
  it('stores exactly what the projection made, and reads it back the same', () => {
    const { repository, indexer } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    const { run, rebuilt } = indexer.run();

    const expected = project(repository.latestItems(), FIXTURE_EXTRACTORS, []);
    expect(rebuilt).toBe(true);
    expect(run.knowledgeHash).toBe(knowledgeHash(expected));
    expect(repository.readProjection()).toEqual(expected);
    expect(run.counts).toEqual({
      concepts: expected.concepts.length,
      passages: expected.passages.length,
      mentions: expected.mentions.length,
      statements: expected.statements.length,
      code: expected.code.length,
    });
  });

  it('does nothing when the log, extractors and corrections are unchanged', () => {
    const { repository, indexer } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    const first = indexer.run();
    repository.appendItems(FIXTURE_ITEMS, 2);
    const second = indexer.run();
    expect(second).toEqual({ run: first.run, rebuilt: false });
  });

  it('rebuilds on a correction, and the correction outlives an extractor upgrade', () => {
    const { db, repository, indexer } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    indexer.run();
    repository.addCorrection({
      id: 'rename',
      at: 5,
      by: 'acc-sofia',
      body: {
        kind: 'concept.rename',
        concept: 'concept:travel-protection',
        name: 'Travel insurance',
      },
    });
    expect(indexer.run().rebuilt).toBe(true);

    const upgraded = createKnowledgeIndexer({
      repository,
      extractors: {
        ...FIXTURE_EXTRACTORS,
        items: FIXTURE_EXTRACTORS.items.map((one) => ({
          ...one,
          version: one.version + 1,
        })),
      },
      now: () => 9000,
    });
    expect(upgraded.run().rebuilt).toBe(true);
    expect(
      db
        .prepare(
          `SELECT name FROM knowledge_concepts WHERE id = 'concept:travel-protection'`,
        )
        .get(),
    ).toEqual({ name: 'Travel insurance' });
  });

  it('makes passages searchable, and concepts findable by any of their names', () => {
    const { db, repository, indexer } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    indexer.run();
    const hits = db
      .prepare(
        `SELECT DISTINCT p.item_id FROM knowledge_passage_search s
         JOIN knowledge_passages p ON p.id = s.passage_id
         WHERE knowledge_passage_search MATCH 'policy email' ORDER BY p.item_id`,
      )
      .all();
    expect(hits).toEqual([
      { item_id: 'jira:TRV-52#comment/10012' },
      { item_id: 'jira:TRV-61' },
    ]);
    expect(
      db
        .prepare(
          `SELECT concept_id FROM knowledge_concept_terms WHERE term = '3ds'`,
        )
        .all(),
    ).toEqual([{ concept_id: 'concept:3ds' }]);
  });
});
