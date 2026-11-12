// Search by meaning over knowledge's passages (docs/plans/hybrid-search.md),
// as product knowledge's utility processes run it: `embedPassages` reads
// every passage the index holds (whatever its kind, so passages added later
// are embedded too) and embeds the texts the cache hasn't seen;
// `createNearestPassages` finds the passages nearest a search's text, from
// vectors it keeps in memory per index run. Electron-free, and the model is
// handed in (`Embedder`), so tests run it with a fake one.

import {
  embeddingKey,
  embeddingText,
  NEAREST,
  nearest,
  type SearchScope,
  type VectorEntry,
} from '../../shared/knowledge/hybrid';
import type { QueryParams } from '../../shared/data/queries';
import type { KnowledgeQueriesWithMeaning } from '../data/knowledge-queries';
import type { KnowledgeRepository } from '../db/knowledge';
import type { EmbeddingsCache } from '../db/embeddings';
import type { Embedder } from './embedder';
import type { ProjectionProgress } from './indexer';

/** Texts embedded between two writes to the cache (and progress reports). */
const BATCH = 64;

export interface EmbedResult {
  model: string;
  /** Passages the index holds. */
  total: number;
  /** Texts embedded this time (the others were in the cache). */
  embedded: number;
  /** Vectors dropped for texts no passage has any more. */
  pruned: number;
}

/** Each passage's id, kind and embedding key, from the index as stored. */
function passageKeys(repository: KnowledgeRepository) {
  return repository.readProjection().passages.map((passage) => {
    const text = embeddingText(passage);
    return {
      id: passage.id,
      kind: passage.kind,
      key: embeddingKey(text),
      text,
    };
  });
}

/**
 * Embeds every passage text `embedder`'s model has no vector for yet, a
 * batch at a time (each batch kept, so a stopped run goes on from there),
 * then drops vectors no passage uses. `signal` stops it between batches.
 */
export async function embedPassages({
  repository,
  cache,
  embedder,
  onProgress,
  signal,
}: {
  repository: KnowledgeRepository;
  cache: EmbeddingsCache;
  embedder: Embedder;
  onProgress?: (progress: ProjectionProgress) => void;
  signal?: AbortSignal;
}): Promise<EmbedResult> {
  const model = embedder.model;
  const passages = passageKeys(repository);
  const textOf = new Map(passages.map((one) => [one.key, one.text]));
  const missing = cache.missing(model, [...textOf.keys()]);
  const label = 'Reading passages for search by meaning';
  // Progress is of every passage, not this run's: a run stopped by a quit
  // goes on from what earlier runs read, and says so.
  const read = passages.length - missing.length;
  let embedded = 0;
  for (let i = 0; i < missing.length; i += BATCH) {
    if (signal?.aborted) break;
    onProgress?.({ label, done: read + embedded, total: passages.length });
    const keys = missing.slice(i, i + BATCH);
    const vectors = await embedder.embed(
      keys.map((key) => textOf.get(key) ?? ''),
      'passage',
    );
    cache.put(model, new Map(keys.map((key, at) => [key, vectors[at]])));
    embedded += keys.length;
  }
  const pruned = signal?.aborted
    ? 0
    : cache.prune(model, new Set(textOf.keys()));
  return { model, total: passages.length, embedded, pruned };
}

export interface NearestPassages {
  /**
   * The ids of the passages nearest `text` in meaning, best first, in
   * `scope`: those the cache has vectors for (a passage not embedded yet is
   * found by its words alone).
   */
  find(text: string, scope?: SearchScope): Promise<string[]>;
}

/**
 * Nearest-neighbour search with `embedder`, over vectors loaded once per
 * index run and model, and again when the indexing process has added some.
 */
export function createNearestPassages({
  repository,
  cache,
  embedder,
  limit = NEAREST,
}: {
  repository: KnowledgeRepository;
  cache: EmbeddingsCache;
  embedder: Embedder;
  limit?: number;
}): NearestPassages {
  let loaded: { stamp: string; entries: VectorEntry[] } | null = null;

  const entries = () => {
    const run = repository.lastRun()?.id ?? 0;
    const stamp = `${run}:${embedder.model}:${cache.count(embedder.model)}`;
    if (loaded?.stamp === stamp) return loaded.entries;
    const passages = passageKeys(repository);
    const vectors = cache.get(
      embedder.model,
      passages.map((one) => one.key),
    );
    loaded = {
      stamp,
      entries: passages.flatMap((one) => {
        const vector = vectors.get(one.key);
        return vector ? [{ id: one.id, kind: one.kind, vector }] : [];
      }),
    };
    return loaded.entries;
  };

  return {
    async find(text, scope) {
      const all = entries();
      if (!all.length || !text.trim()) return [];
      const [query] = await embedder.embed([text], 'query');
      return nearest(query, all, {
        limit,
        minSimilarity: embedder.minSimilarity,
        scope,
      }).map((one) => one.id);
    },
  };
}

/**
 * `knowledgeSearch` as the answering process runs it: fused with the
 * passages nearest in meaning when it has an embedding model (`nearest`)
 * and the search isn't by words alone, else by words, as before. A model
 * that fails (a damaged file) leaves search by words working.
 */
export async function searchByWordsAndMeaning(
  queries: KnowledgeQueriesWithMeaning,
  nearest: NearestPassages | null,
  params: QueryParams<'knowledgeSearch'>,
) {
  if (!nearest || params.mode === 'words' || !params.text.trim())
    return queries.knowledgeSearch(params);
  let ids: string[];
  try {
    ids = await nearest.find(params.text, { kinds: params.kinds });
  } catch {
    return queries.knowledgeSearch(params);
  }
  return queries.hybridSearch(params, ids);
}
