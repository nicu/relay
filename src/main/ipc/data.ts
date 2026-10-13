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
    const params = raw as never;
    // Answer from SQLite now; a stale topic refreshes in the background and
    // arrives as data:changed.
    void sync.read(QUERY_TOPICS[query](params));
    return runQuery(queries, query, params);
  });

  ipcMain.handle(
    DATA_IPC.mutate,
    (event, mutation: unknown, raw: unknown, options?: MutateOptions) => {
      assertAppSender(event);
      if (!isMutationName(mutation)) {
        throw new Error(`Unknown mutation: ${String(mutation)}`);
      }
      const touched = mutationTopics(mutation, raw as never);
      const record = options?.undoable === false ? undefined : recordUndo;
      runMutation(mutations, mutation, raw as never, touched, record);
      sync.changed(touched);
    },
  );

  ipcMain.handle(DATA_IPC.refresh, (event, topic: Topic) => {
    assertAppSender(event);
    return sync.refresh(topic, { force: true });
  });

  ipcMain.handle(DATA_IPC.syncStatusGet, (event) => {
    assertAppSender(event);
    return sync.status();
  });
}
