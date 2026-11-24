import { ipcMain } from 'electron';
import {
  isMutationName,
  paramsOfMutation,
  type MutateOptions,
} from '../../shared/data/mutations';
import type { ReadOptions } from '../../shared/bridge';
import {
  isQueryName,
  paramsOfQuery,
  QUERY_TOPICS,
  type QueryName,
  type QueryParams,
} from '../../shared/data/queries';
import { DATA_IPC } from '../../shared/data/sync';
import { isTopic } from '../../shared/data/topics';
import { errorMessage } from '../../shared/errors';
import { errorRefs, type ErrorRecorder } from '../errors/log';
import type { Write } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import type { SyncEngine } from '../sync/engine';
import { isParams } from '../core/ipc-params';
import { appSender } from '../windows/ipc-sender';
import { isLeftBehind } from '../windows/left-behind';

/**
 * Routes the renderer's data channels to the query and mutation registries and
 * sync. Writes from here come from the app's UI, so undoable ones are recorded
 * on the undo stack (unless the renderer passes `undoable: false`).
 */
export function registerDataIpc(
  queries: Queries,
  write: Write,
  sync: SyncEngine,
  /** Where a read that fails is recorded (a write records in `write`). */
  errors: Pick<ErrorRecorder, 'record' | 'recovered'>,
  /** Each read and its time on main's thread (the load log). */
  onRead?: (query: QueryName, ms: number) => void,
) {
  const read = <Q extends QueryName>(
    query: Q,
    params: QueryParams<Q>,
    options: unknown,
  ) => {
    // Answer from SQLite now; a stale topic refreshes in the background and
    // arrives as data:changed.
    if ((options as ReadOptions | undefined)?.sync !== false) {
      void sync.read(QUERY_TOPICS[query](params));
    }
    const at = performance.now();
    const answer = runQuery(queries, query, params);
    onRead?.(query, performance.now() - at);
    return answer;
  };

  ipcMain.handle(
    DATA_IPC.read,
    async (event, query: unknown, raw: unknown, options: unknown) => {
      const from = appSender(event);
      if (!isQueryName(query))
        throw new Error(`Unknown query: ${String(query)}`);
      if (!isParams(raw))
        throw new Error(`${query}: params must be an object.`);
      // A page an account switch left behind reloads on the next account:
      // nothing it reads now is its to show.
      if (from.leftBehind) return null;
      const ref = errorRefs.query(query);
      try {
        const answer = await read(query, paramsOfQuery(query, raw), options);
        errors.recovered(ref);
        return answer;
      } catch (error) {
        // A read under way as its account closed: answered empty, not a
        // failure.
        if (isLeftBehind(event.sender)) return null;
        errors.record({
          source: 'data',
          command: query,
          message: errorMessage(error),
          ref,
        });
        throw error;
      }
    },
  );

  ipcMain.handle(
    DATA_IPC.mutate,
    (event, mutation: unknown, raw: unknown, options: unknown) => {
      const from = appSender(event);
      if (!isMutationName(mutation)) {
        throw new Error(`Unknown mutation: ${String(mutation)}`);
      }
      if (!isParams(raw) || !isParams(options)) {
        throw new Error(`${mutation}: params must be an object.`);
      }
      // Written from a page an account switch left behind: not this account's.
      if (from.leftBehind) return;
      const undoable = (options as MutateOptions | undefined)?.undoable;
      write(mutation, paramsOfMutation(mutation, raw), {
        record: undoable !== false,
      });
    },
  );

  ipcMain.handle(DATA_IPC.refresh, (event, topic: unknown) => {
    const from = appSender(event);
    if (!isTopic(topic)) throw new Error('Unknown topic.');
    // A page an account switch left behind refreshes nothing of this one.
    if (from.leftBehind) return;
    return sync.refresh(topic, { force: true });
  });

  ipcMain.handle(DATA_IPC.syncStatusGet, (event) => {
    // Left behind: the next account's sync isn't its to show.
    if (appSender(event).leftBehind) return [];
    return sync.status();
  });

  // Gone with the account (docs/plans/multi-account.md): the next one's
  // handlers take the same channels.
  return () => {
    for (const channel of [
      DATA_IPC.read,
      DATA_IPC.mutate,
      DATA_IPC.refresh,
      DATA_IPC.syncStatusGet,
    ])
      ipcMain.removeHandler(channel);
  };
}
