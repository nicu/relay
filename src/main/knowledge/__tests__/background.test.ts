// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { knowledgeHash, project } from '../../../shared/knowledge/project';
import { testDatabase, testKnowledgeIndex } from '../../../test/db';
import {
  FIXTURE_EXTRACTORS,
  FIXTURE_ITEMS,
  issue,
} from '../../../test/knowledge/fixture';
import {
  createKnowledgeQueries,
  workerKnowledgeQueries,
} from '../../data/knowledge-queries';
import { createKnowledgeRepository } from '../../db/knowledge';
import {
  createBackgroundIndexer,
  createKnowledgeIndexer,
  type IndexResult,
} from '../indexer';
import {
  createKnowledgeWorker,
  KnowledgeStopped,
  type WorkerProcess,
} from '../projector';
import type {
  FromKnowledgeWorker,
  KnowledgeCall,
  KnowledgeFiles,
} from '../protocol';

const FILES: KnowledgeFiles = { log: 'relay.db', index: 'knowledge.db' };

/** A worker that answers as worker.ts does, in this process, a tick later. */
function fakeWorker(
  repository = createKnowledgeRepository(testDatabase(), testKnowledgeIndex()),
) {
  const forks: {
    posted: KnowledgeCall['kind'][];
    exit: (code: number) => void;
  }[] = [];
  let killed = 0;
  const queries = createKnowledgeQueries({ repository });
  let clock = 1;
  const fork = (): WorkerProcess => {
    const messages: ((message: FromKnowledgeWorker) => void)[] = [];
    const exits: ((code: number) => void)[] = [];
    const record = {
      posted: [] as KnowledgeCall['kind'][],
      exit: (code: number) => exits.forEach((one) => one(code)),
    };
    forks.push(record);
    return {
      postMessage({ id, call }) {
        record.posted.push(call.kind);
        setTimeout(() => {
          const reply = (message: FromKnowledgeWorker) =>
            messages.forEach((one) => one(message));
          let value: unknown;
          if (call.kind === 'index') {
            value = createKnowledgeIndexer({
              repository,
              extractors: FIXTURE_EXTRACTORS,
              now: () => clock++,
              onProgress: (progress) =>
                reply({ type: 'progress', id, ...progress }),
            }).run();
          } else if (call.kind === 'lastRun') {
            value = repository.lastRun() ?? null;
          } else if (call.kind === 'query') {
            value = (queries[call.query] as (params: unknown) => unknown)(
              call.params,
            );
          } else {
            // Search by meaning's calls: no embedding model here.
            value = null;
          }
          reply({ type: 'done', id, value });
        });
      },
      on(event: 'message' | 'exit', listener: never) {
        (event === 'message' ? messages : exits).push(listener);
      },
      kill: () => {
        killed++;
        return true;
      },
    } as WorkerProcess;
  };
  return { fork, forks, killed: () => killed, repository, queries };
}

function setup() {
  const worker = fakeWorker();
  const client = createKnowledgeWorker(worker.fork);
  const progress: string[] = [];
  const indexer = createBackgroundIndexer(
    () =>
      client.call(FILES, { kind: 'index' }, ({ label }) =>
        progress.push(label),
      ) as Promise<IndexResult>,
  );
  return { repository: worker.repository, worker, client, indexer, progress };
}

describe('the background indexer', () => {
  it('fails a call under way with KnowledgeStopped when stopped on purpose', async () => {
    const { repository, client } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    const call = client.call(FILES, { kind: 'index' });
    void client.stop();
    await expect(call).rejects.toBeInstanceOf(KnowledgeStopped);
  });

  it('indexes in the worker, saying how far it is, and stores the set the projection makes', async () => {
    const { repository, indexer, client, progress } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    const { run, rebuilt } = await indexer.run();
    expect(rebuilt).toBe(true);
    expect(run.knowledgeHash).toBe(
      knowledgeHash(project(repository.projectedItems(), FIXTURE_EXTRACTORS)),
    );
    expect(progress[0]).toBe('Loading what was read');
    expect(progress.at(-1)).toBe('Saving the index');
    client.stop();
  });

  it('decides it is current from stored hashes, without projecting', async () => {
    const { repository, indexer, client, progress } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    await indexer.run();
    progress.length = 0;
    expect((await indexer.run()).rebuilt).toBe(false);
    expect(progress).toEqual([]);

    repository.appendItems([issue({ key: 'TRV-48', summary: 'Changed' })], 2);
    expect((await indexer.run()).rebuilt).toBe(true);
    client.stop();
  });

  it('runs once more for callers that ask while it runs, and only once', async () => {
    const { repository, indexer, worker, client } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    const first = indexer.run();
    repository.appendItems([issue({ key: 'TRV-48', summary: 'Changed' })], 2);
    const [a, b, c] = await Promise.all([first, indexer.run(), indexer.run()]);
    expect(a.rebuilt).toBe(true);
    expect(b).toBe(c);
    // The worker reads the log as it runs: the first run took TRV-48 too.
    expect(b.rebuilt).toBe(false);
    expect(worker.forks.flatMap((one) => one.posted)).toEqual([
      'index',
      'index',
    ]);
    client.stop();
  });

  it('fails what is waiting when the worker exits, and starts a new one next time', async () => {
    const { repository, indexer, worker, client } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    const waiting = client.call(FILES, { kind: 'lastRun' });
    worker.forks[0].exit(1);
    await expect(waiting).rejects.toThrow('exit 1');
    expect((await indexer.run()).rebuilt).toBe(true);
    expect(worker.forks).toHaveLength(2);
    client.stop();
  });

  it('ends the worker once it has been idle', async () => {
    vi.useFakeTimers();
    const worker = fakeWorker();
    const client = createKnowledgeWorker(worker.fork, 1000);
    const last = client.call(FILES, { kind: 'lastRun' });
    await vi.advanceTimersByTimeAsync(1);
    expect(await last).toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    expect(worker.killed()).toBe(1);
    vi.useRealTimers();
  });
});

describe('knowledge queries from the worker', () => {
  it('answers each query as the queries answer where the index is', async () => {
    const { repository, indexer, worker, client } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    await indexer.run();
    const queries = workerKnowledgeQueries((query, params) =>
      client.call(FILES, { kind: 'query', query, params }),
    );
    expect(await queries.knowledgeLastCommits({})).toEqual(
      worker.queries.knowledgeLastCommits({}),
    );
    const search = { text: 'travel protection refunded' };
    expect(await queries.knowledgeSearch(search)).toEqual(
      worker.queries.knowledgeSearch(search),
    );
    client.stop();
  });
});
