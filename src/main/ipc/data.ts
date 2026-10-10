import { ipcMain } from 'electron';
import { isMutationName, MUTATION_TOPICS } from '../../shared/data/mutations';
import { isQueryName, QUERY_TOPICS } from '../../shared/data/queries';
import { DATA_IPC } from '../../shared/data/sync';
import type { Topic } from '../../shared/data/topics';
import { runMutation, type Mutations } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';
import type { SyncEngine } from '../sync/engine';

/** Routes the renderer's data channels to the query and mutation registries and sync. */
export function registerDataIpc(
  queries: Queries,
  mutations: Mutations,
  sync: SyncEngine,
) {
  ipcMain.handle(DATA_IPC.read, (_event, query: unknown, raw: unknown) => {
    if (!isQueryName(query)) throw new Error(`Unknown query: ${String(query)}`);
    const params = raw as never;
    // Answer from SQLite now; a stale topic refreshes in the background and
    // arrives as data:changed.
    void sync.read(QUERY_TOPICS[query](params));
    return runQuery(queries, query, params);
  });

  ipcMain.handle(DATA_IPC.mutate, (_event, mutation: unknown, raw: unknown) => {
    if (!isMutationName(mutation)) {
      throw new Error(`Unknown mutation: ${String(mutation)}`);
    }
    runMutation(mutations, mutation, raw as never);
    sync.changed(MUTATION_TOPICS[mutation]);
  });

  ipcMain.handle(DATA_IPC.refresh, (_event, topic: Topic) =>
    sync.refresh(topic, { force: true }),
  );

  ipcMain.handle(DATA_IPC.syncStatusGet, () => sync.status());
}
