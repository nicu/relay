// Data IPC channels and the sync status every window can show.

import { isRefused, type OutboxStatus } from './outbox';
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

/**
 * Where the app stands with Jira overall, for the title bar, the tray and
 * MCP: `refused` (changes Jira won't take, `conflict` when one changed in Jira
 * since), `fetching` (Fetch Everything), `offline` (`signedOut` when sending
 * waits for a sign-in), `sending` (or reading), `failed` (reads that failed),
 * else `synced`.
 */
export type OverallSync =
  | { state: 'refused'; refused: number; conflict: boolean }
  | { state: 'fetching' }
  | { state: 'offline'; waiting: number; signedOut: boolean }
  | { state: 'sending'; waiting: number }
  | { state: 'failed'; failures: number }
  | { state: 'synced' };

/**
 * Refused changes win, then a long fetch, then offline (with what waits),
 * then sending; else the read sync's own state.
 */
export function overallSync(
  state: SyncState,
  fetching: boolean,
  outbox: OutboxStatus,
  failures: number,
): OverallSync {
  const refused = outbox.entries.filter(isRefused);
  if (refused.length) {
    return {
      state: 'refused',
      refused: refused.length,
      conflict: refused.some((e) => e.state === 'conflict'),
    };
  }
  if (fetching) return { state: 'fetching' };
  const waiting = outbox.entries.length;
  if (state === 'offline' || outbox.paused)
    return { state: 'offline', waiting, signedOut: outbox.paused };
  if (waiting || state === 'syncing') return { state: 'sending', waiting };
  if (state === 'error') return { state: 'failed', failures };
  return { state: 'synced' };
}
