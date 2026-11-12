// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { knowledgeHash, project } from '../../../shared/knowledge/project';
import type { Extractors, SourceItem } from '../../../shared/knowledge/types';
import { testDatabase, testKnowledgeIndex } from '../../../test/db';
import {
  FIXTURE_EXTRACTORS,
  FIXTURE_ITEMS,
  issue,
} from '../../../test/knowledge/fixture';
import { docSnapshotItem } from '../../docs/snapshots';
import { createKnowledgeIndexer } from '../../knowledge/indexer';
import { createKnowledgeRepository } from '../knowledge';

function setup(extractors: Extractors = FIXTURE_EXTRACTORS) {
  const db = testDatabase();
  const index = testKnowledgeIndex();
  const repository = createKnowledgeRepository(db, index);
  let clock = 1000;
  const indexer = createKnowledgeIndexer({
    repository,
    extractors,
    now: () => clock++,
  });
  return { index, repository, indexer };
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
    ).toEqual([[2, 3]]);
    const latest = repository
      .latestItems()
      .find((item) => item.id === 'jira:TRV-48');
    expect(latest).toEqual(renamed);
  });

  it('keeps the latest version only, but every version of a doc', () => {
    const { repository } = setup();
    const doc = (markdown: string, at: number) =>
      docSnapshotItem('https://docs.example.com/spec', 'Spec', markdown, at);
    repository.appendItems([doc('# One', 1)], 1);
    repository.appendItems([doc('# Two', 2)], 2);
    expect(
      repository
        .itemVersions(doc('', 0).id)
        .map((one) => [one.version, one.ingestedAt]),
    ).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });
});

describe('what an index run reads', () => {
  it('reads issues, comments, commits and docs at HEAD; never trees or files read elsewhere', () => {
    const { repository } = setup();
    const file = (rev: string, path: string): SourceItem => ({
      id: `git:web#${rev}/${path}`,
      source: 'git',
      kind: 'git.file',
      occurredAt: 1,
      author: null,
      content: { repo: 'web', rev, path, blob: path, text: '# Doc' },
    });
    repository.appendItems(
      [
        ...FIXTURE_ITEMS,
        file('HEAD', 'docs/a.md'),
        file('v1.0.0', 'docs/a.md'),
        {
          id: 'git:web#tree',
          source: 'git',
          kind: 'git.tree',
          occurredAt: 1,
          author: null,
          content: { repo: 'web', paths: ['docs/a.md'] },
        },
      ],
      1,
    );
    const read = repository.projectedItems().map((one) => one.id);
    expect(read).toContain('git:web#HEAD/docs/a.md');
    expect(read).not.toContain('git:web#v1.0.0/docs/a.md');
    expect(read).not.toContain('git:web#tree');
    expect(
      repository.latestItemsOfKind(['git.tree']).map((one) => one.id),
    ).toEqual(['git:web#tree']);
  });
});

describe('an index run', () => {
  it('stores exactly what the projection made, and reads it back the same', () => {
    const { repository, indexer } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    const { run, rebuilt } = indexer.run();

    const expected = project(repository.projectedItems(), FIXTURE_EXTRACTORS);
    expect(rebuilt).toBe(true);
    expect(run.knowledgeHash).toBe(knowledgeHash(expected));
    expect(repository.readProjection()).toEqual(expected);
    expect(run.counts).toEqual({ passages: expected.passages.length });
  });

  it('does nothing when the log and extractors are unchanged, and rebuilds when either changes', () => {
    const { repository, indexer } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    const first = indexer.run();
    repository.appendItems(FIXTURE_ITEMS, 2);
    expect(indexer.run()).toEqual({ run: first.run, rebuilt: false });

    const upgraded = createKnowledgeIndexer({
      repository,
      extractors: {
        items: FIXTURE_EXTRACTORS.items.map((one) => ({
          ...one,
          version: one.version + 1,
        })),
      },
      now: () => 9000,
    });
    expect(upgraded.run().rebuilt).toBe(true);
    repository.appendItems([issue({ key: 'TRV-48', summary: 'Changed' })], 3);
    expect(upgraded.run().rebuilt).toBe(true);
  });

  it('writes only the passages that changed, and search follows them', () => {
    const { index, repository, indexer } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    indexer.run();
    const rowids = () =>
      new Map(
        (
          index.prepare('SELECT rowid, id FROM knowledge_passages').all() as {
            rowid: number;
            id: string;
          }[]
        ).map((row) => [row.id, row.rowid]),
      );
    const before = rowids();

    repository.appendItems(
      [issue({ key: 'TRV-48', summary: 'Zeppelin boarding passes' })],
      2,
    );
    indexer.run();

    const expected = project(repository.projectedItems(), FIXTURE_EXTRACTORS);
    expect(repository.readProjection()).toEqual(expected);
    const after = rowids();
    const kept = [...after].filter(([id, rowid]) => before.get(id) === rowid);
    expect(kept.length).toBeGreaterThan(0);
    expect(after.size - kept.length).toBeLessThan(after.size / 2);
    const found = repository.passagesByIds(
      repository.searchPassages('"zeppelin"', 10),
    );
    expect(found.map((one) => one.itemId)).toEqual(['jira:TRV-48']);
    const searchRows = index
      .prepare('SELECT count(*) AS n FROM knowledge_passage_search')
      .get() as { n: number };
    expect(searchRows.n).toBe(after.size);
  });

  it('keeps only the latest run, its id still growing', () => {
    const { index, repository, indexer } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    const first = indexer.run().run;
    repository.appendItems([issue({ key: 'TRV-48', summary: 'Changed' })], 2);
    const second = indexer.run().run;
    expect(second.id).toBeGreaterThan(first.id);
    expect(
      index
        .prepare('SELECT id FROM knowledge_runs')
        .all()
        .map((row) => ({ ...row })),
    ).toEqual([{ id: second.id }]);
    expect(repository.lastRun()?.id).toBe(second.id);
  });

  it('makes passages searchable, best match first, and reads them back by id', () => {
    const { repository, indexer } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    indexer.run();
    const ids = repository.searchPassages('"policy" AND "email"', 10);
    const passages = repository.passagesByIds(ids);
    expect(passages.map((one) => one.id)).toEqual(ids);
    expect(new Set(passages.map((one) => one.itemId))).toEqual(
      new Set(['jira:TRV-52#comment/10012', 'jira:TRV-61']),
    );
    expect(repository.passagesByIds(['passage:gone'])).toEqual([]);
  });
});
