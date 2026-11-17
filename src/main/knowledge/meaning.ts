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
/**
 * After each batch, a rest this many times as long as the batch took: the
 * model (on the GPU, or half the cores) works a third of the time, so a long
 * run (a sync bringing thousands of passages) never holds the computer.
 */
const REST_RATIO = 2;
/** The longest rest between batches (ms). */
const REST_MAX = 2_000;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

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
      issueKey: passage.context.issue?.key,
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
  rest = sleep,
}: {
  repository: KnowledgeRepository;
  cache: EmbeddingsCache;
  embedder: Embedder;
  onProgress?: (progress: ProjectionProgress) => void;
  signal?: AbortSignal;
  /** Waits between batches (`REST_RATIO`); tests hand in their own. */
  rest?: (ms: number) => Promise<void>;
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
    const started = performance.now();
    const vectors = await embedder.embed(
      keys.map((key) => textOf.get(key) ?? ''),
      'passage',
    );
    cache.put(model, new Map(keys.map((key, at) => [key, vectors[at]])));
    embedded += keys.length;
    if (i + BATCH < missing.length)
      await rest(
        Math.min(REST_MAX, (performance.now() - started) * REST_RATIO),
      );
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
  /**
   * The issues whose summary is nearest `text` in meaning, most similar
   * first, each once, with its cosine similarity (Similar issues,
   * docs/plans/duplicates.md): summary to summary, both embedded as
   * passages. `key`'s own summary vector, once cached, is used as it is:
   * no model runs then.
   */
  issues(
    text: string,
    limit: number,
    key?: string,
  ): Promise<{ key: string; similarity: number }[]>;
  /**
   * The issues whose summary is nearest a search's `query` in meaning, most
   * similar first, each once (the Search page's Related by meaning): the
   * query embedded as a query, so a word or two finds whole summaries.
   */
  issuesNear(
    query: string,
    limit: number,
  ): Promise<{ key: string; similarity: number }[]>;
  /** The model's cosine floor: below it nothing is near. */
  readonly minSimilarity: number;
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
  // Search's vectors (every passage) and Similar issues' (the issues'
  // summaries alone, a fraction of them): each loaded only when asked, once
  // per index run, model and cache state.
  const stampOf = () =>
    `${repository.lastRun()?.id ?? 0}:${embedder.model}:${
      // The cache's version, not its count: counting reads every row.
      cache.version()
    }`;
  let loaded: { stamp: string; entries: VectorEntry[] } | null = null;
  let summaries: {
    stamp: string;
    entries: VectorEntry[];
    /** Each summary passage's issue, and each issue's summary vector. */
    issueOf: Map<string, string>;
    vectorOf: Map<string, Float32Array>;
  } | null = null;

  const vectorsOf = (
    passages: ReturnType<typeof passageKeys>,
  ): (VectorEntry & { issueKey?: string })[] => {
    const vectors = cache.get(
      embedder.model,
      passages.map((one) => one.key),
    );
    return passages.flatMap((one) => {
      const vector = vectors.get(one.key);
      return vector
        ? [{ id: one.id, kind: one.kind, vector, issueKey: one.issueKey }]
        : [];
    });
  };

  const entries = () => {
    const stamp = stampOf();
    if (loaded?.stamp === stamp) return loaded.entries;
    loaded = { stamp, entries: vectorsOf(passageKeys(repository)) };
    return loaded.entries;
  };

  const summaryEntries = () => {
    const stamp = stampOf();
    if (summaries?.stamp === stamp) return summaries;
    const found = vectorsOf(
      passageKeys(repository).filter(
        (one) => one.kind === 'summary' && one.issueKey,
      ),
    );
    summaries = {
      stamp,
      entries: found,
      issueOf: new Map(found.map((one) => [one.id, one.issueKey!])),
      vectorOf: new Map(found.map((one) => [one.issueKey!, one.vector])),
    };
    return summaries;
  };

  /** The issues of the summaries nearest `vector`, each once, `own` left out. */
  const nearestIssues = (vector: Float32Array, limit: number, own?: string) => {
    const { entries: all, issueOf } = summaryEntries();
    const seen = new Set<string>();
    const found: { key: string; similarity: number }[] = [];
    for (const hit of nearest(vector, all, {
      limit: limit * 2,
      minSimilarity: embedder.minSimilarity,
    })) {
      const key = issueOf.get(hit.id);
      if (!key || key === own || seen.has(key)) continue;
      seen.add(key);
      found.push({ key, similarity: hit.similarity });
      if (found.length >= limit) break;
    }
    return found;
  };

  return {
    minSimilarity: embedder.minSimilarity,
    async issues(text, limit, own) {
      const { entries: all, vectorOf } = summaryEntries();
      if (!all.length || !text.trim()) return [];
      // Its own summary, embedded already: no model run, no GPU.
      const cached = own ? vectorOf.get(own) : undefined;
      const vector = cached ?? (await embedder.embed([text], 'passage'))[0];
      return nearestIssues(vector, limit, own);
    },
    async issuesNear(query, limit) {
      const { entries: all } = summaryEntries();
      if (!all.length || !query.trim()) return [];
      const [vector] = await embedder.embed([query], 'query');
      return nearestIssues(vector, limit);
    },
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
