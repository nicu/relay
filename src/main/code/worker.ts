// The code index's utility process (forked by features/code-index.ts, built
// to .vite/build/code-worker.cjs). Main forks two, as product knowledge
// does: one indexes (git, tree-sitter, writing code.db), one answers
// queries, so a long index run never holds an answer up. code.db is theirs;
// main never opens it.

import { createCodeIndexRepository, openCodeIndex } from '../db/code-index';
import type { FromKnowledgeWorker } from '../knowledge/protocol';
import { runCodeIndex } from './indexer';
import type { CodeCall, CodeFiles } from './protocol';
import { createCodeQueries } from './queries';
import { readBlobText } from './read';

const port = process.parentPort;
const send = (message: FromKnowledgeWorker) => port.postMessage(message);

let open: {
  file: string;
  repository: ReturnType<typeof createCodeIndexRepository>;
  queries: ReturnType<typeof createCodeQueries>;
} | null = null;

function opened(files: CodeFiles) {
  if (open?.file === files.index) return open;
  const repository = createCodeIndexRepository(openCodeIndex(files.index));
  open = {
    file: files.index,
    repository,
    queries: createCodeQueries(repository, readBlobText),
  };
  return open;
}

async function answer(id: number, files: CodeFiles, call: CodeCall) {
  const { repository, queries } = opened(files);
  switch (call.kind) {
    case 'index':
      return runCodeIndex({
        repository,
        repos: call.repos,
        force: call.force,
        now: Date.now,
        onProgress: (progress) => send({ type: 'progress', id, ...progress }),
      });
    case 'lastRun':
      return repository.lastRun() ?? null;
    case 'query':
      return (queries[call.query] as (params: unknown) => unknown)(call.params);
  }
}

// One at a time, in order.
let queue = Promise.resolve();
port.on(
  'message',
  ({ data }: { data: { id: number; files: CodeFiles; call: CodeCall } }) => {
    queue = queue.then(() =>
      answer(data.id, data.files, data.call).then(
        (value) => send({ type: 'done', id: data.id, value }),
        (error: unknown) =>
          send({
            type: 'failed',
            id: data.id,
            message: error instanceof Error ? error.message : String(error),
          }),
      ),
    );
  },
);
