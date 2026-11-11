// The code index (docs/plans/code-index.md): keeps code.db current with the
// linked repositories at HEAD. `code.reindex` runs it (only files whose
// blob changed are parsed again; nothing at all when no repository moved);
// `code.status` (a store) says where it stands, a row of the title bar's
// sync list while it runs. Indexing and answering run in two utility
// processes (.vite/build/code-worker.cjs) that own code.db, through product
// knowledge's client (knowledge/projector.ts). It indexes a little after
// start, when the linked repositories change, and every hour.

import path from 'node:path';
import { utilityProcess } from 'electron';
import { CODE_INDEX_IDLE, type CodeIndexStatus } from '../../shared/code/types';
import { topics } from '../../shared/data/topics';
import type { CodeRepoInput, CodeIndexResult } from '../code/indexer';
import type { CodeCall, CodeFiles } from '../code/protocol';
import { workerCodeQueries, type CodeQueryName } from '../code/queries';
import type { AppContext } from '../core/context';
import { codeIndexFile, type CodeRun } from '../db/code-index';
import { createBackgroundIndexer } from '../knowledge/indexer';
import {
  createKnowledgeWorker,
  type WorkerProcess,
} from '../knowledge/projector';
import type { Topic } from '../../shared/data/topics';

const FIRST_RUN_MS = 20_000;
const RUN_EVERY_MS = 60 * 60 * 1000;
/** How long the process answering queries stays after its last one. */
const READER_IDLE_MS = 10 * 60 * 1000;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const countsOf = (run: CodeRun): CodeIndexStatus['counts'] => ({
  files: run.files,
  symbols: run.symbols,
  edges: run.edges,
  routes: run.routes,
});

export function registerCodeIndex(
  context: AppContext,
  sync: { changed(topics: Topic[]): void },
  dbFile: string,
) {
  const { commands, stores, errors } = context;
  const files: CodeFiles = { index: codeIndexFile(dbFile) };
  stores.define('code.status', CODE_INDEX_IDLE);
  const status = (change: Partial<CodeIndexStatus>) =>
    stores.set('code.status', { ...stores.get('code.status'), ...change });

  const fork = (serviceName: string) => () =>
    utilityProcess.fork(path.join(__dirname, 'code-worker.cjs'), [], {
      serviceName,
    }) as unknown as WorkerProcess<CodeFiles, CodeCall>;
  const builder = createKnowledgeWorker<CodeFiles, CodeCall>(
    fork('Relay Code Index'),
    undefined,
    'The code index',
  );
  const reader = createKnowledgeWorker<CodeFiles, CodeCall>(
    fork('Relay Code'),
    READER_IDLE_MS,
    'The code index',
  );
  const ask = (query: CodeQueryName, params: unknown) =>
    reader.call(files, { kind: 'query', query, params });
  const queries = workerCodeQueries(ask);

  const repos = (): CodeRepoInput[] =>
    stores
      .get('app.preferences')
      .repositories.map(({ name, path: folder }) => ({ name, path: folder }));

  let force = false;
  // One run at a time; asked again while running, once more after.
  const indexer = createBackgroundIndexer<CodeIndexResult>(() => {
    const asked = force;
    force = false;
    return builder.call(
      files,
      { kind: 'index', repos: repos(), force: asked },
      ({ label, done, total }) =>
        status({ phase: 'indexing', label, done, total }),
    ) as Promise<CodeIndexResult>;
  });

  const reindex = async (params?: { force?: boolean }) => {
    if (params?.force) force = true;
    status({
      phase: 'indexing',
      label: 'Indexing code',
      done: 0,
      total: 0,
      error: null,
    });
    try {
      const result = await indexer.run();
      const notes = result.errors.map(({ repo, error }) => `${repo}: ${error}`);
      status({
        phase: notes.length ? 'error' : 'idle',
        label: null,
        lastRunAt: result.run.finishedAt,
        counts: countsOf(result.run),
        error: notes.length ? notes.join(' ') : null,
      });
      if (notes.length)
        errors.record({
          source: 'sync',
          command: 'code.reindex',
          message: `The code index couldn’t read ${notes.join('; ')}`,
          ref: 'code-index',
        });
      // The reader's connection sees the run's commit on its next query.
      if (result.rebuilt) sync.changed([topics.code()]);
      return result.run;
    } catch (error) {
      status({ phase: 'error', label: null, error: messageOf(error) });
      errors.record({
        source: 'sync',
        command: 'code.reindex',
        message: `The code index failed: ${messageOf(error)}`,
        ref: 'code-index',
      });
      throw error;
    }
  };

  commands.handle('code.reindex', async (params) => {
    await reindex(params);
  });
  // What the last run made, for the status until the next one.
  void (builder.call(files, { kind: 'lastRun' }) as Promise<CodeRun | null>)
    .then((last) => {
      if (last && stores.get('code.status').lastRunAt === null)
        status({ lastRunAt: last.finishedAt, counts: countsOf(last) });
    })
    .catch(() => {});

  // Linking or unlinking a repository indexes again.
  let linked = JSON.stringify(repos());
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const now = JSON.stringify(repos());
    if (now === linked) return;
    linked = now;
    void reindex().catch(() => {});
  });
  setTimeout(() => void reindex().catch(() => {}), FIRST_RUN_MS);
  setInterval(() => void reindex().catch(() => {}), RUN_EVERY_MS);

  const stop = async () => {
    await Promise.all([builder.stop(), reader.stop()]);
  };
  commands.handle('code.stop', stop);
  return { queries, ask, stop, file: files.index };
}
