import { ipcMain } from 'electron';
import { isQueryName, QUERY_TOPICS } from '../../shared/data/queries';
import { DATA_IPC } from '../../shared/data/sync';
import type { Topic } from '../../shared/data/topics';
import { runQuery, type Queries } from '../data/queries';
import type { SyncEngine } from '../sync/engine';

/** Routes the renderer's data channels to the query registry and sync. */
export function registerDataIpc(queries: Queries, sync: SyncEngine) {
  ipcMain.handle(DATA_IPC.read, (_event, query: unknown, raw: unknown) => {
    if (!isQueryName(query)) throw new Error(`Unknown query: ${String(query)}`);
    const params = raw as never;
    // Answer from SQLite now; a stale topic refreshes in the background and
    // arrives as data:changed.
    void sync.refresh(QUERY_TOPICS[query](params));
    return runQuery(queries, query, params);
  });

  ipcMain.handle(DATA_IPC.refresh, (_event, topic: Topic) =>
    sync.refresh(topic, { force: true }),
  );

  ipcMain.handle(DATA_IPC.syncStatusGet, () => sync.status());
}
