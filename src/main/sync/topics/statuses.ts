import { isApiError } from 'jira.js';
import { RULE_SCOPE } from '../../../shared/data/queries';
import { topics } from '../../../shared/data/topics';
import type { StatusRepository } from '../../db/statuses';
import { fetchProjectStatuses } from '../../jira/statuses';
import { errorMessage } from '../../../shared/errors';
import { errorRefs } from '../../errors/log';
import type { TopicDeps } from '../deps';
import { DAY } from '../read-cache';

/** A project whose statuses aren't the user's to see: not asked for a day. */
const UNSEEN = new Set([403, 404]);

/**
 * Statuses per project, for the editor's picker. Jira has no one-call
 * equivalent a regular user may run (statuses/search needs admin; /status
 * lacks company-managed project scope), so each project is read on its own:
 * once a day (a failure: once Sync every), restarts or not; when it's new;
 * or on a forced refresh.
 */
export function registerStatusTopic({
  client: clientOf,
  sync,
  cache,
  issues,
  statuses,
  errors,
}: Pick<TopicDeps, 'client' | 'sync' | 'cache' | 'issues' | 'errors'> & {
  statuses: StatusRepository;
}) {
  const idOf = (project: string) => `statuses:${project}`;
  const due = (project: string) => !cache.holds(idOf(project), DAY);

  sync.register(topics.statuses(), async (stale, forced) => {
    const client = clientOf();
    if (!client) return;
    let failure: unknown;
    for (const project of issues.listProjects(RULE_SCOPE)) {
      if (!forced && !due(project)) continue;
      try {
        const rows = await fetchProjectStatuses(client, project);
        if (stale()) return;
        statuses.replaceProject(project, rows);
        cache.mark(idOf(project));
        errors.recovered(errorRefs.site(`statuses of ${project}`));
      } catch (error) {
        if (isApiError(error) && UNSEEN.has(error.status)) {
          cache.mark(idOf(project));
          errors.record({
            source: 'sync',
            command: topics.statuses(),
            message: `${project}’s statuses couldn’t be read: ${errorMessage(error)}`,
            ref: errorRefs.site(`statuses of ${project}`),
          });
        } else {
          cache.fail(idOf(project), error);
          failure ??= error;
        }
      }
    }
    if (failure) throw failure;
  });

  // The projects come from the issue lists, so a list change can bring new
  // ones (or the first ones, after Clear data): those are read then, past
  // the topic's freshness window. Nothing new: nothing is asked. A change
  // during a fetch looks again after it.
  let fetching: Promise<void> | undefined;
  let lookAgain = false;
  const refreshStatuses = () => {
    if (fetching) {
      lookAgain = true;
      return;
    }
    if (!issues.listProjects(RULE_SCOPE).some(due)) return;
    const read = sync.refreshUnread(topics.statuses(), () =>
      issues.listProjects(RULE_SCOPE).some(due),
    );
    fetching = read.finally(() => {
      fetching = undefined;
      if (lookAgain) {
        lookAgain = false;
        refreshStatuses();
      }
    });
  };
  sync.onChanged((changed) => {
    if (changed.some((t) => t.startsWith('list:') || t === topics.inbox()))
      refreshStatuses();
  });
  return refreshStatuses;
}
