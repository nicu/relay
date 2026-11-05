// Product knowledge (docs/plans/product-knowledge.md): keeps the log and
// its projection current. `knowledge.sync` reads the followed projects from
// Jira and the linked repositories from git into the log, then indexes;
// `knowledge.reindex` only indexes (after a correction). Indexing and
// answering run in utility processes (.vite/build/knowledge-worker.cjs)
// that own the index, in its own file: indexing only when the log, the
// extractors or the corrections changed, its queries answered there. `knowledge.status`
// says where it stands, for the title bar's sync popover and the Product
// page. It syncs a little after start, then every few hours.

import path from 'node:path';
import { net, utilityProcess } from 'electron';
import { topics } from '../../shared/data/topics';
import {
  KNOWLEDGE_IDLE,
  type KnowledgeStatus,
} from '../../shared/knowledge/api';
import type { AppContext } from '../core/context';
import { workerKnowledgeQueries } from '../data/knowledge-queries';
import { createKnowledgeRepository, type KnowledgeRun } from '../db/knowledge';
import { knowledgeIndexFile } from '../db/knowledge-index';
import {
  createBackgroundIndexer,
  type IndexResult,
} from '../knowledge/indexer';
import {
  createKnowledgeWorker,
  type WorkerProcess,
} from '../knowledge/projector';
import { createGitKnowledgeSource } from '../knowledge/sources/git';
import {
  createJiraKnowledgeSource,
  JiraKnowledgeOffline,
  syncStateCursors,
} from '../knowledge/sources/jira';
import type { IssueData } from './issues';
import type { JiraService } from './jira-connection';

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

export function registerKnowledge(
  { commands, stores, db }: AppContext,
  jira: JiraService,
  data: IssueData,
  dbFile: string,
) {
  // Main appends to the log; the index is the utility processes' own.
  const repository = createKnowledgeRepository(db);
  const files = { log: dbFile, index: knowledgeIndexFile(dbFile) };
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
      builder.call(files, { kind: 'index' }, ({ label, done, total }) =>
        // A rebuild of a large log takes minutes: say how far it is.
        status({ phase: 'indexing', label, done, total }),
      ) as Promise<IndexResult>,
  );
  const queries = workerKnowledgeQueries((query, params) =>
    reader.call(files, { kind: 'query', query, params }),
  );
  // What the last run made, for the title bar until the next one.
  void (reader.call(files, { kind: 'lastRun' }) as Promise<KnowledgeRun | null>)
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
        void queries.knowledgeTopics({}).catch(() => {});
      }
    } catch (error) {
      status({ phase: 'error', label: null, error: messageOf(error) });
      throw error;
    }
  };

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
          // Offline isn't a failure (the title bar already says it): what's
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

  setTimeout(() => void sync(false).catch(() => {}), FIRST_SYNC_MS);
  setInterval(() => void sync(false).catch(() => {}), SYNC_EVERY_MS);

  const stop = async () => {
    await Promise.all([builder.stop(), reader.stop()]);
  };
  commands.handle('knowledge.stop', stop);

  return { queries, stop };
}
