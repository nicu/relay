import { fetchWeekWorklogs } from '../../jira';
import type { WorklogRepository } from '../../db/worklogs';
import type { TopicDeps } from '../deps';

const WEEK_PREFIX = 'worklogs:';

/**
 * Weeks fetched at once, whoever asks (Activity, the rules, the Week page):
 * each is a search and maybe a request per issue, and a burst of weeks is
 * what Jira rate-limits.
 */
export const WEEKS_AT_ONCE = 2;

/** Runs `task` once fewer than `limit` of its kind are running. */
export function gate(limit: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    // A slot freed goes straight to the one waiting longest, so a call
    // arriving meanwhile can't take it too.
    if (running >= limit) await new Promise<void>((go) => waiting.push(go));
    else running += 1;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}

/**
 * One topic per week of the user's worklogs, fetched when a window reads it.
 * Its cursor lets the next sync read only what changed (jira/worklogs.ts).
 */
export function registerWorklogTopics({
  client,
  settings,
  sync,
  syncState,
  worklogs,
}: Pick<TopicDeps, 'client' | 'settings' | 'sync' | 'syncState'> & {
  worklogs: WorklogRepository;
}) {
  const inTurn = gate(WEEKS_AT_ONCE);
  sync.registerFamily(WEEK_PREFIX, (topic) => async (stale) => {
    const jira = client();
    const account = settings.get('jira.account');
    const week = topic.slice(WEEK_PREFIX.length);
    if (!jira || !account || !/^\d{4}-\d{2}-\d{2}$/.test(week)) return;
    // What the app writes from now on stands over this read (a push landing).
    const readSince = Date.now();
    const cursor = Number(syncState.cursor(topic));
    const previous =
      syncState.get(topic).lastSyncedAt && cursor > 0
        ? { since: cursor, rows: worklogs.weekRows(week) }
        : undefined;
    const result = await inTurn(() =>
      fetchWeekWorklogs(jira, account.id, week, previous),
    );
    if (stale()) return;
    worklogs.replaceWeek(week, result.rows, readSince);
    syncState.setCursor(topic, String(result.cursor));
  });
}
