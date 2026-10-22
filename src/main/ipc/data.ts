import { ipcMain } from 'electron';
import {
  isMutationName,
  mutationTopics,
  type MutateOptions,
} from '../../shared/data/mutations';
import { isQueryName, QUERY_TOPICS } from '../../shared/data/queries';
import { DATA_IPC } from '../../shared/data/sync';
import type { Topic } from '../../shared/data/topics';
import {
  runMutation,
  type Mutations,
  type RecordUndo,
} from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import type { SyncEngine } from '../sync/engine';
import { isParams } from '../core/ipc-params';
import { assertAppSender } from '../windows/app-url';

/**
 * Routes the renderer's data channels to the query and mutation registries and
 * sync. Writes from here come from the app's UI, so undoable ones are recorded
 * on the undo stack (unless the renderer passes `undoable: false`).
 */
export function registerDataIpc(
  queries: Queries,
  mutations: Mutations,
  sync: SyncEngine,
  recordUndo: RecordUndo,
) {
  ipcMain.handle(DATA_IPC.read, (event, query: unknown, raw: unknown) => {
    assertAppSender(event);
    if (!isQueryName(query)) throw new Error(`Unknown query: ${String(query)}`);
    if (!isParams(raw)) throw new Error(`${query}: params must be an object.`);
    const params = raw as never;
    // Answer from SQLite now; a stale topic refreshes in the background and
    // arrives as data:changed.
    void sync.read(QUERY_TOPICS[query](params));
    return runQuery(queries, query, params);
  });

  ipcMain.handle(
    DATA_IPC.mutate,
    (event, mutation: unknown, raw: unknown, options: unknown) => {
      assertAppSender(event);
      if (!isMutationName(mutation)) {
        throw new Error(`Unknown mutation: ${String(mutation)}`);
      }
      if (!isParams(raw) || !isParams(options)) {
        throw new Error(`${mutation}: params must be an object.`);
      }
      const touched = mutationTopics(mutation, raw as never);
      const undoable = (options as MutateOptions | undefined)?.undoable;
      const record = undoable === false ? undefined : recordUndo;
      runMutation(mutations, mutation, raw as never, touched, record);
      sync.changed(touched);
    },
  );

  ipcMain.handle(DATA_IPC.refresh, (event, topic: unknown) => {
    assertAppSender(event);
    if (typeof topic !== 'string') throw new Error('Unknown topic.');
    return sync.refresh(topic as Topic, { force: true });
  });

  ipcMain.handle(DATA_IPC.syncStatusGet, (event) => {
    assertAppSender(event);
    return sync.status();
  });
}
