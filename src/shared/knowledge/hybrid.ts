// Hybrid search over knowledge's passages (docs/plans/hybrid-search.md):
// full-text search's list (BM25, by words) and nearest-neighbour search's
// list (cosine, by meaning, when an embedding model is on this computer),
// fused by Reciprocal Rank Fusion. Pure and synchronous, so the workers, a
// test and anything else rank alike; the vectors come from the worker.

import { counted } from '../format';
import { stableHash } from './hash';
import type { Passage } from './types';

/**
 * RRF's constant: a hit at rank r scores 1 / (k + r). 60 is the paper's,
 * and keeps a lone first place in one list from beating a hit both lists
 * rank well.
 */
export const RRF_K = 60;

/** The most nearest neighbours a search fuses: as many as full-text search's hits. */
export const NEAREST = 50;

/** How much of a passage is embedded: a small model reads ~512 tokens. */
export const EMBED_CHARS = 2000;

/** How a hit was found: its words, its meaning, or both. */
export type HitMatch = 'words' | 'meaning' | 'both';

/**
 * The text a passage is embedded from: its headings, then its text, cut to
 * `EMBED_CHARS`. Kinds added later embed the same way, from what every
 * passage has.
 */
export function embeddingText(
  passage: Pick<Passage, 'headingPath' | 'text'>,
): string {
  const heading = passage.headingPath.join(' › ');
  const text = heading ? `${heading}\n${passage.text}` : passage.text;
  return text.slice(0, EMBED_CHARS);
}

/**
 * The embeddings cache's key for a text: the same text is embedded once
 * per model, whatever passage (or index run) it's in.
 */
export const embeddingKey = (text: string) => stableHash(text);

/** `vector` scaled to length 1 (all zeros stays zeros), so cosine is a dot product. */
export function normalized(vector: ArrayLike<number>): Float32Array {
  const out = Float32Array.from(vector);
  let sum = 0;
  for (const value of out) sum += value * value;
  const length = Math.sqrt(sum);
  if (length > 0) for (let i = 0; i < out.length; i++) out[i] /= length;
  return out;
}

/** Cosine of two vectors of length 1. */
export function similarity(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < n; i++) dot += a[i] * b[i];
  return dot;
}

/** A passage's vector, with what a scope filters on. */
export interface VectorEntry {
  id: string;
  kind: string;
  vector: Float32Array;
}

/** What a search is limited to: passages of these kinds only, when given. */
export interface SearchScope {
  kinds?: readonly string[];
}

export const inScope = (entry: { kind: string }, scope: SearchScope) =>
  !scope.kinds || scope.kinds.includes(entry.kind);

/**
 * The passages nearest `query` (length 1), most similar first, ties by id:
 * at most `limit`, in `scope`, and none under `minSimilarity`. Brute force:
 * a dot product per passage, a few milliseconds for tens of thousands.
 */
export function nearest(
  query: Float32Array,
  entries: readonly VectorEntry[],
  options: { limit: number; minSimilarity: number; scope?: SearchScope },
): { id: string; similarity: number }[] {
  const scope = options.scope ?? {};
  const found: { id: string; similarity: number }[] = [];
  for (const entry of entries) {
    if (!inScope(entry, scope)) continue;
    const score = similarity(query, entry.vector);
    if (score >= options.minSimilarity)
      found.push({ id: entry.id, similarity: score });
  }
  found.sort(
    (a, b) =>
      b.similarity - a.similarity || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return found.slice(0, options.limit);
}

/**
 * Reciprocal Rank Fusion: each id scores the sum of 1 / (k + rank) over the
 * lists that hold it (rank from 1), best first; ties keep the order the
 * lists first gave them.
 */
export function fuseRanks(
  lists: readonly (readonly string[])[],
  k = RRF_K,
): string[] {
  const scores = new Map<string, number>();
  for (const list of lists) {
    list.forEach((id, index) => {
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + index + 1));
    });
  }
  return [...scores.entries()]
    .map(([id, score], order) => ({ id, score, order }))
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((one) => one.id);
}

/**
 * A search's ranking: full-text search's ids (best first) fused with the
 * nearest passages' (best first), at most `limit`, each with how it was
 * found. Without vectors (`semantic` null: no embedding model, or a search
 * by words only) it's full-text search's order, as before.
 */
export function hybridRanking({
  lexical,
  semantic,
  limit,
}: {
  lexical: readonly string[];
  semantic: readonly string[] | null;
  limit: number;
}): { ids: string[]; match: Map<string, HitMatch> } {
  const words = new Set(lexical);
  const meaning = new Set(semantic ?? []);
  const ids = (semantic ? fuseRanks([lexical, semantic]) : [...lexical]).slice(
    0,
    limit,
  );
  const match = new Map<string, HitMatch>(
    ids.map((id) => [
      id,
      words.has(id) && meaning.has(id)
        ? 'both'
        : words.has(id)
          ? 'words'
          : 'meaning',
    ]),
  );
  return { ids, match };
}

/**
 * Settings › Model's line under search's model once it's ready: how much of
 * the index it has read (`KnowledgeStatus.meaning`).
 */
export function meaningLine(
  meaning: { embedded: number; total: number } | null | undefined,
) {
  if (!meaning)
    return 'Finds passages by meaning as well as words once it has read them.';
  return meaning.embedded >= meaning.total
    ? `Finds passages by meaning as well as words: ${counted(meaning.total, 'passage')} read. Nothing leaves this computer.`
    : `Reading passages: ${counted(meaning.embedded, 'passage')} of ${meaning.total.toLocaleString()}. Search uses the ones read; reading goes on while Relay is open.`;
}
