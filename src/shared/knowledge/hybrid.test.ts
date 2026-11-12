import { describe, expect, it } from 'vitest';
import {
  embeddingKey,
  embeddingText,
  EMBED_CHARS,
  fuseRanks,
  hybridRanking,
  meaningLine,
  nearest,
  normalized,
  similarity,
} from './hybrid';

const v = (...values: number[]) => normalized(values);

describe('hybrid search', () => {
  it('fuses ranks: a hit both lists rank well beats a lone first place', () => {
    expect(
      fuseRanks([
        ['a', 'b', 'c'],
        ['b', 'd'],
      ]),
    ).toEqual(['b', 'a', 'd', 'c']);
  });

  it('keeps the lists’ first order on a tie', () => {
    expect(fuseRanks([['a'], ['b']])).toEqual(['a', 'b']);
    expect(fuseRanks([])).toEqual([]);
  });

  it('is full-text search’s order alone without vectors', () => {
    const { ids, match } = hybridRanking({
      lexical: ['x', 'y'],
      semantic: null,
      limit: 1,
    });
    expect(ids).toEqual(['x']);
    expect(match.get('x')).toBe('words');
  });

  it('says how each hit was found', () => {
    const { ids, match } = hybridRanking({
      lexical: ['words', 'both'],
      semantic: ['both', 'meaning'],
      limit: 10,
    });
    expect(ids).toEqual(['both', 'words', 'meaning']);
    expect(Object.fromEntries(match)).toEqual({
      both: 'both',
      words: 'words',
      meaning: 'meaning',
    });
  });

  it('finds the nearest vectors, above the floor, in scope, ties by id', () => {
    const entries = [
      { id: 'refund', kind: 'spec', vector: v(1, 0.1, 0) },
      { id: 'refund-commit', kind: 'commit', vector: v(1, 0.1, 0) },
      { id: 'login', kind: 'spec', vector: v(0, 1, 0) },
      { id: 'almost', kind: 'spec', vector: v(0.9, 0.4, 0) },
      { id: 'a-twin', kind: 'spec', vector: v(1, 0.1, 0) },
    ];
    const query = v(1, 0.1, 0);
    expect(
      nearest(query, entries, { limit: 10, minSimilarity: 0.5 }).map(
        (one) => one.id,
      ),
    ).toEqual(['a-twin', 'refund', 'refund-commit', 'almost']);
    expect(
      nearest(query, entries, {
        limit: 2,
        minSimilarity: 0.5,
        scope: { kinds: ['spec'] },
      }).map((one) => one.id),
    ).toEqual(['a-twin', 'refund']);
    expect(
      nearest(query, entries, { limit: 10, minSimilarity: 0.99 }),
    ).toHaveLength(3);
  });

  it('normalises vectors so cosine is a dot product', () => {
    expect(similarity(v(3, 4), v(3, 4))).toBeCloseTo(1);
    expect(similarity(v(1, 0), v(0, 1))).toBeCloseTo(0);
    expect([...normalized([0, 0])]).toEqual([0, 0]);
  });

  it('embeds a passage from its headings and text, cut to size, keyed by that text', () => {
    expect(
      embeddingText({ headingPath: ['Spec', 'Refunds'], text: 'Paid back.' }),
    ).toBe('Spec › Refunds\nPaid back.');
    expect(
      embeddingText({ headingPath: [], text: 'x'.repeat(5000) }),
    ).toHaveLength(EMBED_CHARS);
    expect(embeddingKey('a')).toBe(embeddingKey('a'));
    expect(embeddingKey('a')).not.toBe(embeddingKey('b'));
  });

  it('says how much the model has read', () => {
    expect(meaningLine(null)).toMatch(/once it has read them/);
    expect(meaningLine({ embedded: 1200, total: 1200 })).toBe(
      'Finds passages by meaning as well as words: 1,200 passages read. Nothing leaves this computer.',
    );
    expect(meaningLine({ embedded: 10, total: 1200 })).toBe(
      'Reading passages: 10 passages of 1,200. Search uses the ones read; reading goes on while Relay is open.',
    );
  });
});
