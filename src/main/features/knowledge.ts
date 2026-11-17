// Product knowledge (docs/plans/product-knowledge.md): keeps the log and
// its projection current. On its own, a little after start and then every
// few hours, it reads the followed projects from Jira and the linked
// repositories from git into the log, then indexes (`knowledge.sync`, by id
// only: tests and automation); `knowledge.reindex` only indexes (after a correction). Indexing and
// answering run in utility processes (.vite/build/knowledge-worker.cjs)
// that own the index, in its own file: indexing only when the log, the
// extractors or the corrections changed, its queries answered there. `knowledge.status`
// says where it stands, for the sidebar's sync popover and the Product
// page. It syncs a little after start, then every few hours. With search's
// embedding model downloaded, each index run is followed by embedding the
// passages the cache hasn't read (docs/plans/hybrid-search.md), and
// `knowledge.downloadSearchModel` / `knowledge.removeSearchModel` fetch and
// drop that model.

import path from 'node:path';
import { net, utilityProcess } from 'electron';
import { DEFAULT_EMBEDDING_MODEL } from '../../shared/builtin-models';
import { topics } from '../../shared/data/topics';
import {
  KNOWLEDGE_IDLE,
  type KnowledgeStatus,
} from '../../shared/knowledge/api';
import { readyEmbeddingModel } from '../assistant/builtin-models';
import type { AppContext } from '../core/context';
import { workerKnowledgeQueries } from '../data/knowledge-queries';
import type { OffMainContext, OffMainRead } from '../knowledge/reads';
import { embeddingsFile } from '../db/embeddings';
import { createKnowledgeRepository, type KnowledgeRun } from '../db/knowledge';
import { knowledgeIndexFile } from '../db/knowledge-index';
import {
  createBackgroundIndexer,
  type IndexResult,
} from '../knowledge/indexer';
import type { EmbedResult } from '../knowledge/meaning';
import {
  createKnowledgeWorker,
  type WorkerProcess,
} from '../knowledge/projector';
import type { KnowledgeFiles } from '../knowledge/protocol';
import { createGitKnowledgeSource } from '../knowledge/sources/git';
import {
  createJiraKnowledgeSource,
  JiraKnowledgeOffline,
  syncStateCursors,
} from '../knowledge/sources/jira';
import type { IssueData } from './issues';
import type { JiraService } from './jira-connection';
import { KnowledgeStopped } from '../knowledge/projector';

/** The first sync after start: late enough not to slow the app's own. */
const FIRST_SYNC_MS = 30_000;
const SYNC_EVERY_MS = 6 * 60 * 60 * 1000;
/** A sync not forced skips when the last one is this recent. */
const FRESH_FOR_MS = 10 * 60 * 1000;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** How long the process answering queries stays after its last one. */
const READER_IDLE_MS = 15 * 60 * 1000;
/** Heap the knowledge processes may grow to (MB). */
const WORKER_HEAP_MB = 8192;

const countsOf = (run: KnowledgeRun) => ({ passages: run.counts.passages });

/** Search's embedding model when it's ready; null before Settings › Model has defined its store. */
function searchModel(context: Pick<AppContext, 'stores'>) {
  try {
    return readyEmbeddingModel(context);
  } catch {
    return null;
  }
}

export function registerKnowledge(
  context: AppContext,
  jira: JiraService,
  data: IssueData,
  dbFile: string,
) {
  const { commands, stores, db } = context;
  // Main appends to the log; the index is the utility processes' own.
  const repository = createKnowledgeRepository(db);
  // The embedding model is named on each call: downloaded or removed, the
  // workers see it on their next one.
  const files = (): KnowledgeFiles => ({
    log: dbFile,
    index: knowledgeIndexFile(dbFile),
    embeddings: embeddingsFile(dbFile),
    embedder: searchModel(context),
  });
  stores.define('knowledge.status', KNOWLEDGE_IDLE);
  const status = (change: Partial<KnowledgeStatus>) =>
    stores.set('knowledge.status', {
      ...stores.get('knowledge.status'),
      ...change,
    });

  // Two processes: one rebuilds the index, one answers from it, so a
  // rebuild's minutes never hold an answer up. The reader stays a while: it
  // holds the related index, which takes seconds to make again.
  // A large log's projection holds gigabytes at once: room for it, as the
  // default heap of a utility process is smaller than its peak.
  const fork = (serviceName: string) => () =>
    utilityProcess.fork(path.join(__dirname, 'knowledge-worker.cjs'), [], {
      serviceName,
      execArgv: [`--max-old-space-size=${WORKER_HEAP_MB}`],
    }) as unknown as WorkerProcess;
  const builder = createKnowledgeWorker(fork('Relay Knowledge Index'));
  const reader = createKnowledgeWorker(fork('Relay Knowledge'), READER_IDLE_MS);
  const indexer = createBackgroundIndexer(
    () =>
      builder.call(files(), { kind: 'index' }, ({ label, done, total }) =>
        // A rebuild of a large log takes minutes: say how far it is.
        status({ phase: 'indexing', label, done, total }),
      ) as Promise<IndexResult>,
  );
  const queries = workerKnowledgeQueries((query, params) =>
    reader.call(files(), { kind: 'query', query, params }),
  );
  // What the last run made, for the sidebar's status until the next one.
  void (
    reader.call(files(), { kind: 'lastRun' }) as Promise<KnowledgeRun | null>
  )
    .then((last) => {
      if (last && stores.get('knowledge.status').lastRunAt === null) {
        status({ lastRunAt: last.finishedAt, counts: countsOf(last) });
      }
    })
    .catch(() => {});
  const jiraSource = createJiraKnowledgeSource({
    client: () => jira.client(),
    online: () => net.isOnline(),
    log: repository,
    cursors: syncStateCursors(data.syncState),
    now: () => Date.now(),
  });
  const gitSource = createGitKnowledgeSource({
    log: repository,
    state: data.syncState,
    now: () => Date.now(),
  });

  /** Indexes; `notes`: what the sync before couldn't read, kept as the error. */
  const reindex = async (notes: string[] = []) => {
    status({ phase: 'indexing', label: 'Indexing', done: 0, total: 0 });
    try {
      const { run, rebuilt } = await indexer.run();
      status({
        phase: notes.length > 0 ? 'error' : 'idle',
        label: null,
        lastRunAt: run.finishedAt,
        counts: countsOf(run),
        error: notes.length > 0 ? notes.join(' ') : null,
      });
      if (rebuilt) {
        data.sync.changed([topics.knowledge()]);
        // Index the links now, before the window asks.
        void queries.knowledgeLastCommits({}).catch(() => {});
      }
    } catch (error) {
      status({ phase: 'error', label: null, error: messageOf(error) });
      throw error;
    }
    // Minutes the first time on a large index: not part of the run.
    void embed();
  };

  /**
   * Embeds the passages the cache hasn't read, when search's embedding
   * model is on this computer; one at a time, again after if asked while
   * running. A failure is logged and leaves search by words as it was.
   */
  const embed = (() => {
    let running: Promise<void> | null = null;
    let again = false;
    const once = async () => {
      const model = searchModel(context);
      if (!model) {
        status({ meaning: null });
        return;
      }
      // The sync's own error stays shown once this is done.
      const after = (): Partial<KnowledgeStatus> => ({
        phase: stores.get('knowledge.status').error === null ? 'idle' : 'error',
        label: null,
      });
      status({
        phase: 'indexing',
        label: 'Search by meaning',
        done: 0,
        total: 0,
      });
      try {
        const result = (await builder.call(
          files(),
          { kind: 'embed' },
          // Each batch: how much of the index search by meaning covers now,
          // so Settings shows it while reading, not only once it's done.
          ({ label, done, total }) =>
            status({
              phase: 'indexing',
              label,
              done,
              total,
              meaning: { model: model.id, embedded: done, total },
            }),
        )) as EmbedResult | null;
        status({
          ...after(),
          meaning: result && {
            model: result.model,
            embedded: result.total,
            total: result.total,
          },
        });
        if (result && result.embedded > 0)
          data.sync.changed([topics.knowledge()]);
      } catch (error) {
        status(after());
        // Stopped on purpose (its account closing): nothing went wrong.
        if (error instanceof KnowledgeStopped) return;
        context.errors.record({
          source: 'sync',
          command: 'search by meaning',
          message: `Search by meaning couldn’t read the latest passages: ${messageOf(error)}`,
          ref: 'knowledge:embed',
        });
      }
    };
    return (): Promise<void> => {
      if (running) {
        again = true;
        return running;
      }
      running = once().finally(() => {
        running = null;
        if (again) {
          again = false;
          void embed();
        }
      });
      return running;
    };
  })();

  // The model arriving (downloaded, or found on disk at start) starts
  // reading the passages; it going drops search by meaning (the workers
  // drop its vectors on their next call).
  let modelReady = searchModel(context) !== null;
  stores.subscribe((id) => {
    if (id !== 'assistant.models') return;
    const ready = searchModel(context) !== null;
    if (ready === modelReady) return;
    modelReady = ready;
    if (ready) void embed();
    else {
      // Removed: its vectors of Jira text and docs go with it.
      status({ meaning: null });
      void builder
        .call(files(), { kind: 'forgetVectors' })
        .catch((error: unknown) => {
          if (error instanceof KnowledgeStopped) return;
          context.errors.record({
            source: 'sync',
            command: 'search by meaning',
            message: `Search by meaning couldn’t drop its vectors: ${messageOf(error)}`,
            ref: 'knowledge:embed',
          });
        });
    }
    data.sync.changed([topics.knowledge()]);
  });

  let syncing: Promise<void> | null = null;
  let syncedAt = 0;
  const sync = (force: boolean) => {
    if (syncing) return syncing;
    if (!force && Date.now() - syncedAt < FRESH_FOR_MS)
      return Promise.resolve();
    syncing = (async () => {
      const notes: string[] = [];
      const progress =
        (phase: KnowledgeStatus['phase']) =>
        ({
          label,
          done,
          total,
        }: {
          label: string;
          done: number;
          total: number;
        }) =>
          status({ phase, label, done, total, error: null });
      const projects = stores.get('projects.followed');
      if (projects.length > 0) {
        status({ phase: 'jira', label: 'Reading Jira', done: 0, total: 0 });
        try {
          await jiraSource.sync({ projects, onProgress: progress('jira') });
        } catch (error) {
          // Offline isn't a failure (the sidebar already says it): what's
          // in the log still indexes, git needs no network, and the next
          // sync goes on from the cursor.
          if (!(error instanceof JiraKnowledgeOffline)) {
            notes.push(`Jira: ${messageOf(error)}`);
          }
        }
      }
      const repos = stores.get('app.preferences').repositories;
      if (repos.length > 0) {
        status({
          phase: 'git',
          label: 'Reading repositories',
          done: 0,
          total: 0,
        });
        try {
          const { errors } = await gitSource.sync({
            repos,
            onProgress: progress('git'),
          });
          for (const { repo, error } of errors) notes.push(`${repo}: ${error}`);
        } catch (error) {
          notes.push(`Git: ${messageOf(error)}`);
        }
      }
      syncedAt = Date.now();
      await reindex(notes);
    })().finally(() => {
      syncing = null;
    });
    return syncing;
  };

  commands.handle('knowledge.sync', (params) => sync(params?.force ?? true));
  commands.handle('knowledge.reindex', () => reindex());
  // Search's embedding model is a catalog entry like the Built-in chat
  // models: the same download manager, store and Settings row.
  commands.handle('knowledge.downloadSearchModel', async () => {
    const ended = await commands.run('assistant.downloadModel', {
      id: DEFAULT_EMBEDDING_MODEL,
    });
    return ended ?? stores.get('assistant.models')[DEFAULT_EMBEDDING_MODEL];
  });
  commands.handle('knowledge.removeSearchModel', () =>
    commands.run('assistant.removeModel', { id: DEFAULT_EMBEDDING_MODEL }),
  );

  context.scope.timeout(() => void sync(false).catch(() => {}), FIRST_SYNC_MS);
  context.scope.interval(() => void sync(false).catch(() => {}), SYNC_EVERY_MS);

  const stop = async () => {
    await Promise.all([builder.stop(), reader.stop()]);
  };
  // Its processes hold the account's files open.
  context.scope.add(() => void stop());
  commands.handle('knowledge.stop', stop);

  return {
    queries,
    stop,
    /** A read moved off main's thread (knowledge/reads.ts), with main's context. */
    read: (read: OffMainRead, params: unknown, context: OffMainContext) =>
      reader.call(files(), { kind: 'read', read, params, context }),
  };
}
