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
 * waits for a sign-in), `paused` (Jira's rate limit, until when), `sending`
 * (or reading), `failed` (reads that failed), else `synced`.
 */
export type OverallSync =
  | { state: 'refused'; refused: number; conflict: boolean }
  | { state: 'fetching' }
  | { state: 'offline'; waiting: number; signedOut: boolean }
  | { state: 'paused'; waiting: number; until: number }
  | { state: 'sending'; waiting: number }
  | { state: 'failed'; failures: number }
  | { state: 'synced' };

/**
 * Refused changes win, then a long fetch, then offline (with what waits),
 * then Jira's rate limit, then sending; else the read sync's own state.
 */
export function overallSync(
  state: SyncState,
  fetching: boolean,
  outbox: OutboxStatus,
  failures: number,
  pausedUntil: number | null = null,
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
  if (pausedUntil) return { state: 'paused', waiting, until: pausedUntil };
  if (waiting || state === 'syncing') return { state: 'sending', waiting };
  if (state === 'error') return { state: 'failed', failures };
  return { state: 'synced' };
}

/** How each kind of topic is named, one and many, for what's syncing. */
const TOPIC_NOUNS: [prefix: string, one: string, many: string][] = [
  ['list:epic:', 'epic', 'epics'],
  ['list:project-done:', 'project’s done issues', 'projects’ done issues'],
  ['list:project:', 'project', 'projects'],
  ['list:release:', 'release', 'releases'],
  ['issue:', 'issue', 'issues'],
  ['worklogs:', 'week of worklogs', 'weeks of worklogs'],
  ['list:assigned', 'My work', 'My work'],
  ['list:triage', 'Triage', 'Triage'],
  ['list:epics', 'the epics', 'the epics'],
  ['inbox', 'Inbox', 'Inbox'],
  ['activity', 'Activity', 'Activity'],
];

/**
 * What's syncing, in a few words (`40 epics, 12 projects, Inbox`): each
 * kind of topic with how many, the most first, at most `max` kinds.
 */
export function syncingText(topics: readonly Topic[], max = 3): string {
  const counts = new Map<string, { one: string; many: string; n: number }>();
  for (const topic of topics) {
    const [, one, many] = TOPIC_NOUNS.find(([prefix]) =>
      topic.startsWith(prefix),
    ) ?? ['', 'other', 'others'];
    const entry = counts.get(many) ?? { one, many, n: 0 };
    entry.n++;
    counts.set(many, entry);
  }
  const named = (entry: { one: string; many: string; n: number }) =>
    entry.one === entry.many
      ? entry.one
      : `${entry.n} ${entry.n === 1 ? entry.one : entry.many}`;
  const kinds = [...counts.values()].sort((a, b) => b.n - a.n);
  const shown = kinds.slice(0, max).map(named);
  const rest = kinds.length - shown.length;
  return [...shown, ...(rest > 0 ? [`${rest} more`] : [])].join(', ');
}
