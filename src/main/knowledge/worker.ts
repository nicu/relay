// Product knowledge's utility process (forked by projector.ts, built to
// .vite/build/knowledge-worker.cjs): parsing every file and passage is too
// much for main's thread. It answers one message at a time: the
// extractors' versions hash, or a projection of the items it's sent. It
// reads nothing and writes nothing: main owns SQLite.

import { extractorsHash, project } from '../../shared/knowledge/project';
import { loadExtractors } from './extractors';
import type { FromKnowledgeWorker, ToKnowledgeWorker } from './protocol';

const port = process.parentPort;
const send = (message: FromKnowledgeWorker) => port.postMessage(message);

async function answer(
  message: ToKnowledgeWorker,
): Promise<FromKnowledgeWorker> {
  const extractors = await loadExtractors();
  if (message.type === 'versions') {
    return {
      type: 'versions',
      id: message.id,
      extractorsHash: extractorsHash(extractors),
    };
  }
  return {
    type: 'done',
    id: message.id,
    set: project(message.items, extractors, message.corrections),
  };
}

// One at a time, in order: a projection holds a lot in memory.
let queue = Promise.resolve();
port.on('message', ({ data }: { data: ToKnowledgeWorker }) => {
  queue = queue.then(() =>
    answer(data).then(send, (error: unknown) =>
      send({
        type: 'failed',
        id: data.id,
        message: error instanceof Error ? error.message : String(error),
      }),
    ),
  );
});
