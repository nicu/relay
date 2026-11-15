// Turns text into vectors for search by meaning (docs/plans/hybrid-search.md),
// with a small GGUF embedding model through node-llama-cpp, in product
// knowledge's utility process (worker.ts), never in main. Tests hand in a
// fake `Embedder` instead.

import type { EmbeddingModel } from '../../shared/builtin-models';
import { normalized } from '../../shared/knowledge/hybrid';
import { loadOnGpuOrCpu } from './llama';

/** What search by meaning needs of a model. */
export interface Embedder {
  /** The model's id: the embeddings cache keeps vectors per model. */
  readonly model: string;
  /** Its cosine floor (`EmbeddingModel.minSimilarity`). */
  readonly minSimilarity: number;
  /**
   * Vectors of length 1 for `texts`, in order: `query` for a search's text
   * (with the model's retrieval instruction), `passage` for what's searched.
   */
  embed(
    texts: readonly string[],
    role: 'query' | 'passage',
  ): Promise<Float32Array[]>;
  dispose(): Promise<void>;
}

/** Tokens left out of a context for the model's own start and end tokens. */
const SPECIAL_TOKENS = 8;

/** `model`'s checked file, run with node-llama-cpp; loaded on the first call. */
export function createLlamaEmbedder(
  model: EmbeddingModel,
  file: string,
): Embedder {
  type Loaded = {
    dispose(): Promise<void>;
    embedOne(text: string): Promise<readonly number[]>;
  };
  let loading: Promise<Loaded> | null = null;
  const load = () =>
    (loading ??= (async () => {
      const { model: loaded, context } = await loadOnGpuOrCpu(
        file,
        (gguf, threads) =>
          gguf.createEmbeddingContext({
            contextSize: { max: model.contextSize },
            threads,
          }),
      );
      const room =
        Math.max(16, context.model.trainContextSize) - SPECIAL_TOKENS;
      const limit = Math.min(model.contextSize - SPECIAL_TOKENS, room);
      return {
        async embedOne(text: string) {
          // Longer text is cut to what the model reads at once.
          const tokens = loaded.tokenize(text).slice(0, limit);
          return (await context.getEmbeddingFor(tokens)).vector;
        },
        async dispose() {
          await context.dispose();
          await loaded.dispose();
        },
      };
    })());

  return {
    model: model.id,
    minSimilarity: model.minSimilarity,
    async embed(texts, role) {
      const loaded = await load();
      const out: Float32Array[] = [];
      for (const text of texts) {
        const input = role === 'query' ? model.queryPrefix + text : text;
        out.push(normalized(await loaded.embedOne(input)));
      }
      return out;
    },
    async dispose() {
      const current = loading;
      loading = null;
      if (current) await (await current).dispose();
    },
  };
}
