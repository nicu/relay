// Product knowledge's utility process (forked by features/knowledge.ts,
// built to .vite/build/knowledge-worker.cjs). Main forks two: one rebuilds
// the index, one answers queries, so a rebuild never holds an answer up.
// Each owns what main can't afford on its thread: reading the log whole,
// splitting it into passages, writing the index (its own file, so its long
// write never holds the app's database) and indexing links for answers.
// It opens the app's database only to read the log. With search's
// embedding model on this computer it also embeds passages into the
// embeddings cache (its own file) and answers search by meaning too
// (meaning.ts, docs/plans/hybrid-search.md).

import { embeddingModel } from '../../shared/builtin-models';
import { createKnowledgeQueries } from '../data/knowledge-queries';
import { createEmbeddingsCache, openEmbeddings } from '../db/embeddings';
import { createKnowledgeRepository } from '../db/knowledge';
import { openKnowledgeIndex, openKnowledgeLog } from '../db/knowledge-index';
import { createLlamaEmbedder, type Embedder } from './embedder';
import { createOffMainReads } from './reads';
import { loadExtractors } from './extractors';
import { createKnowledgeIndexer } from './indexer';
import {
  createNearestPassages,
  embedPassages,
  searchByWordsAndMeaning,
  type NearestPassages,
} from './meaning';
import type {
  FromKnowledgeWorker,
  KnowledgeFiles,
  ToKnowledgeWorker,
} from './protocol';

const port = process.parentPort;
const send = (message: FromKnowledgeWorker) => port.postMessage(message);

/** The files open now: main names the same two until the account changes. */
let open: {
  key: string;
  repository: ReturnType<typeof createKnowledgeRepository>;
  queries: ReturnType<typeof createKnowledgeQueries>;
  reads: ReturnType<typeof createOffMainReads>;
} | null = null;

function opened(files: KnowledgeFiles) {
  const key = `${files.log}\n${files.index}`;
  if (open?.key === key) return open;
  const log = openKnowledgeLog(files.log);
  const repository = createKnowledgeRepository(
    log,
    openKnowledgeIndex(files.index),
  );
  const queries = createKnowledgeQueries({
    repository,
  });
  open = {
    key,
    repository,
    queries,
    reads: createOffMainReads(log, queries),
  };
  return open;
}

/** The embeddings cache, and the model with its search, while main names the same ones. */
let meaning: {
  key: string;
  close(): void;
  cache: ReturnType<typeof createEmbeddingsCache>;
  embedder: Embedder | null;
  nearest: NearestPassages | null;
} | null = null;

function meaningOf(
  files: KnowledgeFiles,
  repository: ReturnType<typeof createKnowledgeRepository>,
) {
  if (!files.embeddings) return null;
  // Another account's files, or another model: open them again.
  const key = [
    files.log,
    files.index,
    files.embeddings,
    files.embedder?.file ?? '',
  ].join('\n');
  if (meaning?.key === key) return meaning;
  void meaning?.embedder?.dispose();
  meaning?.close();
  const db = openEmbeddings(files.embeddings);
  const cache = createEmbeddingsCache(db);
  const model = files.embedder && embeddingModel(files.embedder.id);
  // A model replaced: the old one's vectors go. (One not named isn't
  // removed: at start main names it once it has found its file.)
  if (model) cache.keepOnly(model.id);
  const embedder =
    model && files.embedder
      ? createLlamaEmbedder(model, files.embedder.file)
      : null;
  meaning = {
    key,
    close: () => db.close(),
    cache,
    embedder,
    nearest: embedder
      ? createNearestPassages({ repository, cache, embedder })
      : null,
  };
  return meaning;
}

async function answer({ id, files, call }: ToKnowledgeWorker) {
  const { repository, queries, reads } = opened(files);
  switch (call.kind) {
    case 'index':
      return createKnowledgeIndexer({
        repository,
        extractors: await loadExtractors(),
        now: Date.now,
        onProgress: (progress) => send({ type: 'progress', id, ...progress }),
      }).run();
    case 'lastRun':
      return repository.lastRun() ?? null;
    case 'embed': {
      const now = meaningOf(files, repository);
      if (!now?.embedder) return null;
      return embedPassages({
        repository,
        cache: now.cache,
        embedder: now.embedder,
        onProgress: (progress) => send({ type: 'progress', id, ...progress }),
      });
    }
    case 'forgetVectors': {
      meaningOf(files, repository)?.cache.keepOnly(null);
      return null;
    }
    case 'query':
      if (call.query === 'knowledgeSearch') {
        return searchByWordsAndMeaning(
          queries,
          meaningOf(files, repository)?.nearest ?? null,
          call.params as Parameters<typeof queries.knowledgeSearch>[0],
        );
      }
      return (queries[call.query] as (params: unknown) => unknown)(call.params);
    case 'read':
      return reads.answer(
        call.read,
        call.params as never,
        call.context,
        meaningOf(files, repository)?.nearest ?? null,
      );
  }
}

// One at a time, in order: an index run holds a lot in memory.
let queue = Promise.resolve();
port.on('message', ({ data }: { data: ToKnowledgeWorker }) => {
  queue = queue.then(() =>
    answer(data).then(
      (value) => send({ type: 'done', id: data.id, value }),
      (error: unknown) =>
        send({
          type: 'failed',
          id: data.id,
          message: error instanceof Error ? error.message : String(error),
        }),
    ),
  );
});
