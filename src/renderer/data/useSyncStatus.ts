import { useSyncExternalStore } from 'react';
import type { SyncState, TopicSyncStatus } from '../../shared/data/sync';
import type { Topic } from '../../shared/data/topics';

// This window's mirror of main's per-topic sync status.
let statuses = new Map<Topic, TopicSyncStatus>();
const listeners = new Set<() => void>();

function update(status: TopicSyncStatus) {
  statuses = new Map(statuses).set(status.topic, status);
  for (const listener of listeners) listener();
}

window.relay.data.onSyncStatus(update);
void window.relay.data.syncStatus().then((all) => all.forEach(update));

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface SyncSummary {
  state: SyncState;
  lastSyncedAt: number | null;
  error?: string;
  /** The topics syncing now (what the sidebar names). */
  syncing: Topic[];
}

// The most pressing state wins when summarising several topics.
const PRIORITY: SyncState[] = ['syncing', 'error', 'offline', 'idle'];

function summarise(list: TopicSyncStatus[]): SyncSummary {
  const state =
    PRIORITY.find((candidate) => list.some((s) => s.state === candidate)) ??
    'idle';
  const lastSyncedAt = list.reduce<number | null>(
    (latest, s) =>
      s.lastSyncedAt !== null && (latest === null || s.lastSyncedAt > latest)
        ? s.lastSyncedAt
        : latest,
    null,
  );
  return {
    state,
    lastSyncedAt,
    error: list.find((s) => s.state === 'error')?.error,
    syncing: list.filter((s) => s.state === 'syncing').map((s) => s.topic),
  };
}

/** Sync status of one topic, or of every topic when none is given. */
export function useSyncStatus(topic?: Topic): SyncSummary {
  const snapshot = useSyncExternalStore(subscribe, () => statuses);
  const list = topic
    ? [snapshot.get(topic)].filter((s): s is TopicSyncStatus => !!s)
    : [...snapshot.values()];
  return summarise(list);
}

/** Sync status of each of several topics, in order. */
export function useSyncStatuses(topics: Topic[]): SyncSummary[] {
  const snapshot = useSyncExternalStore(subscribe, () => statuses);
  return topics.map((topic) =>
    summarise([snapshot.get(topic)].filter((s): s is TopicSyncStatus => !!s)),
  );
}

/** Topics whose last sync failed. */
export function useSyncFailures(): TopicSyncStatus[] {
  const snapshot = useSyncExternalStore(subscribe, () => statuses);
  return [...snapshot.values()].filter((s) => s.state === 'error');
}
