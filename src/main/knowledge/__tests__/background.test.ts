// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  extractorsHash,
  knowledgeHash,
  project,
} from '../../../shared/knowledge/project';
import { testDatabase } from '../../../test/db';
import {
  FIXTURE_EXTRACTORS,
  FIXTURE_ITEMS,
  issue,
} from '../../../test/knowledge/fixture';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createBackgroundIndexer } from '../indexer';
import { createWorkerProjector, type WorkerProcess } from '../projector';
import type { FromKnowledgeWorker, ToKnowledgeWorker } from '../protocol';

/** A worker that answers as worker.ts does, in this process, a tick later. */
function fakeWorker() {
  const forks: {
    posted: ToKnowledgeWorker['type'][];
    exit: (code: number) => void;
  }[] = [];
  let killed = 0;
  const fork = (): WorkerProcess => {
    const messages: ((message: FromKnowledgeWorker) => void)[] = [];
    const exits: ((code: number) => void)[] = [];
    const record = {
      posted: [] as ToKnowledgeWorker['type'][],
      exit: (code: number) => exits.forEach((one) => one(code)),
    };
    forks.push(record);
    return {
      postMessage(message) {
        record.posted.push(message.type);
        setTimeout(() => {
          const answer: FromKnowledgeWorker =
            message.type === 'versions'
              ? {
                  type: 'versions',
                  id: message.id,
                  extractorsHash: extractorsHash(FIXTURE_EXTRACTORS),
                }
              : {
                  type: 'done',
                  id: message.id,
                  set: project(
                    message.items,
                    FIXTURE_EXTRACTORS,
                    message.corrections,
                  ),
                };
          messages.forEach((one) => one(answer));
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
  return { fork, forks, killed: () => killed };
}

function setup() {
  const repository = createKnowledgeRepository(testDatabase());
  const worker = fakeWorker();
  const projector = createWorkerProjector(worker.fork);
  let clock = 1;
  const indexer = createBackgroundIndexer({
    repository,
    projector,
    now: () => clock++,
  });
  return { repository, worker, projector, indexer };
}

describe('the background indexer', () => {
  it('projects in the worker and stores the same set the projection makes', async () => {
    const { repository, indexer, projector } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    const { run, rebuilt } = await indexer.run();
    expect(rebuilt).toBe(true);
    expect(run.knowledgeHash).toBe(
      knowledgeHash(project(repository.latestItems(), FIXTURE_EXTRACTORS, [])),
    );
    projector.stop();
  });

  it('decides it is current from stored hashes, without projecting', async () => {
    const { repository, indexer, worker, projector } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    await indexer.run();
    const second = await indexer.run();
    expect(second.rebuilt).toBe(false);
    expect(worker.forks.flatMap((one) => one.posted)).toEqual([
      'versions',
      'project',
    ]);

    repository.appendItems([issue({ key: 'TRV-48', summary: 'Changed' })], 2);
    expect((await indexer.run()).rebuilt).toBe(true);
    projector.stop();
  });

  it('runs once more for callers that ask while it runs, and only once', async () => {
    const { repository, indexer, worker, projector } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    const first = indexer.run();
    repository.appendItems([issue({ key: 'TRV-48', summary: 'Changed' })], 2);
    const [a, b, c] = await Promise.all([first, indexer.run(), indexer.run()]);
    expect(a.rebuilt).toBe(true);
    expect(b).toBe(c);
    expect(b.rebuilt).toBe(true);
    expect(
      worker.forks
        .flatMap((one) => one.posted)
        .filter((type) => type === 'project'),
    ).toHaveLength(2);
    projector.stop();
  });

  it('fails what is waiting when the worker exits, and starts a new one next time', async () => {
    const { repository, indexer, worker, projector } = setup();
    repository.appendItems(FIXTURE_ITEMS, 1);
    const versions = projector.versions();
    worker.forks[0].exit(1);
    await expect(versions).rejects.toThrow('exit 1');
    expect((await indexer.run()).rebuilt).toBe(true);
    expect(worker.forks).toHaveLength(2);
    projector.stop();
  });

  it('ends the worker once it has been idle', async () => {
    vi.useFakeTimers();
    const worker = fakeWorker();
    const projector = createWorkerProjector(worker.fork, 1000);
    const versions = projector.versions();
    await vi.advanceTimersByTimeAsync(1);
    await versions;
    await vi.advanceTimersByTimeAsync(1000);
    expect(worker.killed()).toBe(1);
    vi.useRealTimers();
  });
});
