// What the read worker does with a window's read: checked as main's
// `data:read` checks it, answered from the worker's registry. Apart from
// worker.ts (which needs Electron's parentPort) so tests run it directly.

import type { PortAnswer, PortRead } from '../../shared/data/read-worker';
import { isWorkerQuery } from '../../shared/data/read-worker';
import { paramsOfQuery, QUERY_TOPICS } from '../../shared/data/queries';
import type { ReadOptions } from '../../shared/bridge';
import type { Topic } from '../../shared/data/topics';
import { isParams } from '../core/ipc-params';
import type { createWorkerQueries } from './registry';
import type { FromReadWorker } from './protocol';
import { errorMessage } from '../../shared/errors';

type WorkerQueries = ReturnType<typeof createWorkerQueries>;

/**
 * Answers one read: only WORKER_QUERIES, with params as `paramsOfQuery`
 * reads them. Tells main the topic read (so it refreshes it if stale,
 * unless `{ sync: false }`) and how long the read took, or that it failed.
 */
export function serveRead(
  queries: WorkerQueries,
  { id, query, params, options }: PortRead,
  tell: (message: FromReadWorker) => void,
): PortAnswer {
  try {
    if (!isWorkerQuery(query)) throw new Error(`Unknown query: ${query}`);
    if (!isParams(params))
      throw new Error(`${query}: params must be an object.`);
    const checked = paramsOfQuery(query, params);
    if ((options as ReadOptions | undefined)?.sync !== false) {
      const topicOf = QUERY_TOPICS[query] as (p: unknown) => Topic;
      tell({ type: 'read', topic: topicOf(checked) });
    }
    const at = performance.now();
    const value = (queries[query] as (p: unknown) => unknown)(checked);
    tell({ type: 'took', query, ms: performance.now() - at });
    return { id, ok: true, value };
  } catch (error) {
    const message = errorMessage(error);
    tell({ type: 'failed', query, message });
    return { id, ok: false, message };
  }
}
