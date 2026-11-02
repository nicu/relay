import { fetchWeekWorklogs } from '../../jira';
import type { WorklogRepository } from '../../db/worklogs';
import type { TopicDeps } from '../deps';

const WEEK_PREFIX = 'worklogs:';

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
  sync.registerFamily(WEEK_PREFIX, (topic) => async (stale) => {
    const jira = client();
    const account = settings.get('jira.account');
    const week = topic.slice(WEEK_PREFIX.length);
    if (!jira || !account || !/^\d{4}-\d{2}-\d{2}$/.test(week)) return;
    const cursor = Number(syncState.cursor(topic));
    const previous =
      syncState.get(topic).lastSyncedAt && cursor > 0
        ? { since: cursor, rows: worklogs.weekRows(week) }
        : undefined;
    const result = await fetchWeekWorklogs(jira, account.id, week, previous);
    if (stale()) return;
    worklogs.replaceWeek(week, result.rows);
    syncState.setCursor(topic, String(result.cursor));
  });
}
