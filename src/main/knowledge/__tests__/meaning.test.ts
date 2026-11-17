// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { normalized } from '../../../shared/knowledge/hybrid';
import { testDatabase, testKnowledgeIndex } from '../../../test/db';
import { FIXTURE_EXTRACTORS } from '../../../test/knowledge/fixture';
import { adf, day, logBuilder, PEOPLE } from '../../../test/knowledge/log';
import { createKnowledgeQueries } from '../../data/knowledge-queries';
import { createEmbeddingsCache, openEmbeddings } from '../../db/embeddings';
import { createKnowledgeRepository } from '../../db/knowledge';
import type { Embedder } from '../embedder';
import { createKnowledgeIndexer } from '../indexer';
import {
  createNearestPassages,
  embedPassages,
  searchByWordsAndMeaning,
} from '../meaning';

const NOW = Date.parse('2026-11-04T10:00:00Z');

/**
 * A stand-in for an embedding model: a text's vector counts the concepts
 * its words belong to, so "reimburse" is near "refund" without sharing a
 * word, as a real model makes them.
 */
const CONCEPTS: RegExp[] = [
  /refund|reimburs|money back|paid back/gi,
  /login|sign in|password/gi,
  /release|ship/gi,
];
function fakeEmbedder(options: { fails?: boolean } = {}) {
  const embedded: string[] = [];
  const embedder: Embedder = {
    model: 'fake-embedder',
    minSimilarity: 0.5,
    embed(texts, role) {
      if (options.fails) return Promise.reject(new Error('Damaged model'));
      if (role === 'passage') embedded.push(...texts);
      return Promise.resolve(
        texts.map((text) =>
          normalized([
            ...CONCEPTS.map((concept) => text.match(concept)?.length ?? 0),
            0.05,
          ]),
        ),
      );
    },
    dispose: () => Promise.resolve(),
  };
  return { embedder, embedded };
}

function setup() {
  const k = logBuilder();
  k.issue({
    key: 'PAY-7',
    summary: 'Refund within 14 days',
    description: adf('Refunds are paid back to the original card.'),
  });
  k.issue({
    key: 'AUTH-2',
    summary: 'Sign in with a password',
    description: adf('The login form keeps the email typed.'),
  });
  k.commit(
    {
      repo: 'web',
      sha: 'c1',
      subject: 'PAY-7: refund window',
      files: [{ path: 'src/refunds/window.ts', change: 'M' }],
    },
    day('2026-09-01'),
  );
  const repository = createKnowledgeRepository(
    testDatabase(),
    testKnowledgeIndex(),
  );
  const indexer = createKnowledgeIndexer({
    repository,
    extractors: FIXTURE_EXTRACTORS,
    now: () => NOW,
  });
  repository.appendItems(k.build(), NOW);
  indexer.run();
  const cache = createEmbeddingsCache(openEmbeddings(':memory:'));
  return {
    k,
    repository,
    indexer,
    cache,
    queries: createKnowledgeQueries({ repository }),
  };
}

describe('search by meaning', () => {
  it('embeds every passage once: a rebuilt index embeds only what is new', async () => {
    const { k, repository, indexer, cache } = setup();
    const { embedder, embedded } = fakeEmbedder();
    const first = await embedPassages({ repository, cache, embedder });
    const passages = repository.readProjection().passages.length;
    expect(first).toMatchObject({ model: 'fake-embedder', total: passages });
    expect(first.embedded).toBeGreaterThan(0);
    expect(cache.count('fake-embedder')).toBe(first.embedded);

    expect(await embedPassages({ repository, cache, embedder })).toMatchObject({
      embedded: 0,
      pruned: 0,
    });

    // A new comment rebuilds the whole index; only its text is embedded.
    embedded.length = 0;
    k.comment(
      'PAY-7',
      '9',
      'Customers want their money back sooner.',
      PEOPLE.LIAM,
      day('2026-09-03'),
    );
    repository.appendItems(k.build(), NOW + 1);
    expect(indexer.run().rebuilt).toBe(true);
    const progress: { done: number; total: number }[] = [];
    const again = await embedPassages({
      repository,
      cache,
      embedder,
      onProgress: ({ done, total }) => progress.push({ done, total }),
    });
    expect(again.embedded).toBe(1);
    expect(embedded).toEqual(['Customers want their money back sooner.']);
    // A run that goes on from earlier ones counts what they read, of every
    // passage: Settings shows how much search by meaning covers.
    const all = repository.readProjection().passages.length;
    expect(progress).toEqual([{ done: all - 1, total: all }]);
  });

  it('rests between batches, so a long run never holds the computer', async () => {
    const { k, repository, indexer, cache } = setup();
    for (let i = 0; i < 70; i++)
      k.comment(
        'PAY-7',
        `c${i}`,
        `Refund note number ${i}`,
        PEOPLE.LIAM,
        day('2026-09-03'),
      );
    repository.appendItems(k.build(), NOW + 1);
    indexer.run();
    const { embedder } = fakeEmbedder();
    const rests: number[] = [];
    const run = await embedPassages({
      repository,
      cache,
      embedder,
      rest: (ms) => {
        rests.push(ms);
        return Promise.resolve();
      },
    });
    // A rest after every batch but the last, at most two seconds each.
    expect(rests).toHaveLength(Math.ceil(run.embedded / 64) - 1);
    expect(rests.length).toBeGreaterThan(0);
    for (const ms of rests) expect(ms).toBeLessThanOrEqual(2_000);
  });

  it('finds a passage by meaning that shares no word with the search, fused with word matches', async () => {
    const { repository, cache, queries } = setup();
    const { embedder } = fakeEmbedder();
    await embedPassages({ repository, cache, embedder });
    const nearest = createNearestPassages({ repository, cache, embedder });

    const byWords = await searchByWordsAndMeaning(queries, null, {
      text: 'reimburse',
    });
    expect(byWords.data.hits).toEqual([]);

    const { data } = await searchByWordsAndMeaning(queries, nearest, {
      text: 'reimburse',
    });
    expect(data.hits.map((hit) => hit.issue?.key ?? hit.source.label)).toEqual(
      expect.arrayContaining(['PAY-7']),
    );
    expect(data.hits.every((hit) => hit.match === 'meaning')).toBe(true);
    expect(data.hits.some((hit) => hit.issue?.key === 'AUTH-2')).toBe(false);

    const both = await searchByWordsAndMeaning(queries, nearest, {
      text: 'refund',
    });
    expect(both.data.hits[0].match).toBe('both');
  });

  it('searches words alone when asked, keeps to the kinds asked, and falls back to words when the model fails', async () => {
    const { repository, cache, queries } = setup();
    const { embedder } = fakeEmbedder();
    await embedPassages({ repository, cache, embedder });
    const nearest = createNearestPassages({ repository, cache, embedder });

    const words = await searchByWordsAndMeaning(queries, nearest, {
      text: 'reimburse',
      mode: 'words',
    });
    expect(words.data.hits).toEqual([]);

    const commits = await searchByWordsAndMeaning(queries, nearest, {
      text: 'reimburse',
      kinds: ['commit'],
    });
    expect(commits.data.hits.map((hit) => hit.kind)).toEqual(['commit']);

    const broken = createNearestPassages({
      repository,
      cache,
      embedder: { ...fakeEmbedder({ fails: true }).embedder },
    });
    const fallback = await searchByWordsAndMeaning(queries, broken, {
      text: 'refund',
    });
    expect(fallback.data.hits.length).toBeGreaterThan(0);
    expect(fallback.data.hits.every((hit) => hit.match === undefined)).toBe(
      true,
    );
  });

  it('finds nothing by meaning before the passages are read', async () => {
    const { repository, cache, queries } = setup();
    const { embedder } = fakeEmbedder();
    const nearest = createNearestPassages({ repository, cache, embedder });
    const { data } = await searchByWordsAndMeaning(queries, nearest, {
      text: 'reimburse',
    });
    expect(data.hits).toEqual([]);
  });

  it('finds the issues whose summary is nearest in meaning, from the cache when it holds the issue’s own', async () => {
    const { repository, cache } = setup();
    const { embedder, embedded } = fakeEmbedder();
    await embedPassages({ repository, cache, embedder });
    const nearest = createNearestPassages({ repository, cache, embedder });

    // No word in common with "Refund within 14 days": found by meaning.
    const found = await nearest.issues('Customers get their money back', 5);
    expect(found[0].key).toBe('PAY-7');
    expect(found.map((one) => one.key)).not.toContain('AUTH-2');

    // The issue's own summary is cached: no model runs, itself left out.
    const before = embedded.length;
    const own = await nearest.issues('Refund within 14 days', 5, 'PAY-7');
    expect(embedded.length).toBe(before);
    expect(own.map((one) => one.key)).not.toContain('PAY-7');
  });

  it('finds the issues a search’s words are about, embedded as a query', async () => {
    const { repository, cache } = setup();
    const { embedder } = fakeEmbedder();
    const roles: string[] = [];
    const watched: Embedder = {
      ...embedder,
      embed: (texts, role) => {
        roles.push(role);
        return embedder.embed(texts, role);
      },
    };
    await embedPassages({ repository, cache, embedder });
    const nearest = createNearestPassages({
      repository,
      cache,
      embedder: watched,
    });

    const found = await nearest.issuesNear('reimbursement', 5);
    expect(found.map((one) => one.key)).toEqual(['PAY-7']);
    expect(roles).toEqual(['query']);
    expect(await nearest.issuesNear('  ', 5)).toEqual([]);
  });
});
