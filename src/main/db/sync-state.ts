import type { Topic } from '../../shared/data/topics';
import type { Database } from './database';

export interface SyncStateRow {
  topic: Topic;
  lastSyncedAt: number | null;
  error: string | null;
}

export interface SyncStateRepository {
  get(topic: Topic): SyncStateRow;
  all(): SyncStateRow[];
  markSynced(topic: Topic, at: number): void;
  markError(topic: Topic, error: string): void;
  /** Drops the topic's last error, keeping when it last synced. */
  clearError(topic: Topic): void;
  /** The topic's incremental cursor, as its fetcher stored it. */
  cursor(topic: Topic): string | null;
  /** Stores the topic's incremental cursor (kept until `forget` / `clear`). */
  setCursor(topic: Topic, cursor: string | null): void;
  /** Forgets one topic, so its next sync is a first (full) sync. */
  forget(topic: Topic): void;
  clear(): void;
}

interface Row {
  topic: Topic;
  last_synced_at: number | null;
  error: string | null;
}

const toState = (row: Row): SyncStateRow => ({
  topic: row.topic,
  lastSyncedAt: row.last_synced_at,
  error: row.error,
});

export function createSyncStateRepository(db: Database): SyncStateRepository {
  const select = db.prepare(
    'SELECT topic, last_synced_at, error FROM sync_state WHERE topic = ?',
  );
  const selectAll = db.prepare(
    'SELECT topic, last_synced_at, error FROM sync_state',
  );
  const synced = db.prepare(
    `INSERT INTO sync_state (topic, last_synced_at, error) VALUES (?, ?, NULL)
     ON CONFLICT (topic) DO UPDATE SET last_synced_at = excluded.last_synced_at, error = NULL`,
  );
  const failed = db.prepare(
    `INSERT INTO sync_state (topic, error) VALUES (?, ?)
     ON CONFLICT (topic) DO UPDATE SET error = excluded.error`,
  );
  const unfailed = db.prepare(
    'UPDATE sync_state SET error = NULL WHERE topic = ?',
  );

  const remove = db.prepare('DELETE FROM sync_state WHERE topic = ?');
  const selectCursor = db.prepare(
    'SELECT cursor FROM sync_state WHERE topic = ?',
  );
  const writeCursor = db.prepare(
    `INSERT INTO sync_state (topic, cursor) VALUES (?, ?)
     ON CONFLICT (topic) DO UPDATE SET cursor = excluded.cursor`,
  );

  return {
    get(topic) {
      const row = select.get(topic) as Row | undefined;
      return row ? toState(row) : { topic, lastSyncedAt: null, error: null };
    },
    all() {
      return (selectAll.all() as unknown as Row[]).map(toState);
    },
    markSynced(topic, at) {
      synced.run(topic, at);
    },
    markError(topic, error) {
      failed.run(topic, error);
    },
    clearError(topic) {
      unfailed.run(topic);
    },
    cursor(topic) {
      const row = selectCursor.get(topic) as
        | { cursor: string | null }
        | undefined;
      return row?.cursor ?? null;
    },
    setCursor(topic, cursor) {
      writeCursor.run(topic, cursor);
    },
    forget(topic) {
      remove.run(topic);
    },
    clear() {
      db.exec('DELETE FROM sync_state');
    },
  };
}
