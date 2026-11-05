// Product knowledge's utility process (forked by features/knowledge.ts,
// built to .vite/build/knowledge-worker.cjs). Main forks two: one rebuilds
// the index, one answers queries, so a rebuild never holds an answer up.
// Each owns what main can't afford on its thread: reading the log whole,
// splitting it into passages, writing the index (its own file, so its long
// write never holds the app's database) and indexing links for answers.
// It opens the app's database only to read the log.

import { createKnowledgeQueries } from '../data/knowledge-queries';
import { createKnowledgeRepository } from '../db/knowledge';
import { openKnowledgeIndex, openKnowledgeLog } from '../db/knowledge-index';
import { loadExtractors } from './extractors';
import { createKnowledgeIndexer } from './indexer';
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
} | null = null;

function opened(files: KnowledgeFiles) {
  const key = `${files.log}\n${files.index}`;
  if (open?.key === key) return open;
  const repository = createKnowledgeRepository(
    openKnowledgeLog(files.log),
    openKnowledgeIndex(files.index),
  );
  open = { key, repository, queries: createKnowledgeQueries({ repository }) };
  return open;
}

async function answer({ id, files, call }: ToKnowledgeWorker) {
  const { repository, queries } = opened(files);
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
    case 'query':
      return (queries[call.query] as (params: unknown) => unknown)(call.params);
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
