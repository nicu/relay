// Data IPC channels and the sync status every window can show.

import type { Topic } from './topics';

export const DATA_IPC = {
  /** invoke `{ query, params }` → Snapshot; asks sync to refresh a stale topic. */
  read: 'data:read',
  /** invoke `{ mutation, params }`: applies a write locally, broadcasts data:changed. */
  mutate: 'data:mutate',
  /** invoke: force-refresh a topic (pull to refresh, retry). */
  refresh: 'data:refresh',
  /** broadcast `Topic[]` after any committed write, local or from Jira. */
  changed: 'data:changed',
  /** invoke: every topic's current sync status. */
  syncStatusGet: 'sync:status:get',
  /** broadcast `TopicSyncStatus` when a topic starts, finishes or fails. */
  syncStatus: 'sync:status',
} as const;

export type SyncState = 'idle' | 'syncing' | 'error' | 'offline';

export interface TopicSyncStatus {
  topic: Topic;
  state: SyncState;
  lastSyncedAt: number | null;
  error?: string;
}
