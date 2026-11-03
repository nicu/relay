import { projectList } from '../../../shared/data/queries';
import { topics, type Topic } from '../../../shared/data/topics';
import { fetchProjectIssues } from '../../jira';
import type { TopicDeps } from '../deps';

/** One project's list topic: `list:project:PAY`. */
export const PROJECT_PREFIX = `list:${projectList('')}`;

/** A Jira project key: letters first, then letters, digits or `_`. */
const PROJECT_KEY = /^[A-Z][A-Z0-9_]*$/;

/**
 * One topic per project (`list:project:PAY`): everything in it, every type,
 * whoever it's assigned to (its page), fetched when the page reads it and
 * kept warm after that, as an epic's list is.
 */
export function registerProjectTopics(
  deps: Pick<
    TopicDeps,
    'client' | 'issues' | 'site' | 'sync' | 'syncState' | 'stores'
  >,
) {
  const { issues, site, sync, syncState, stores } = deps;
  const projectTopics = new Set<Topic>();
  sync.registerFamily(PROJECT_PREFIX, (topic) => {
    projectTopics.add(topic);
    return async (stale) => {
      const client = deps.client();
      const key = topic.slice(PROJECT_PREFIX.length);
      if (!client || !PROJECT_KEY.test(key)) return;
      await site.loadFields(client);
      const rows = await fetchProjectIssues(
        client,
        key,
        stores.get('app.preferences').keepDays,
        site.extraIssueFields(),
      );
      if (stale()) return;
      issues.replaceList(projectList(key), rows);
    };
  });

  return {
    projectTopics,
    /**
     * Keeps the issue lists of these projects only (the followed ones, the
     * page shown); the others go, with the issues no other list holds.
     */
    keepProjectLists(keys: readonly string[]) {
      const kept = new Set(keys.map(projectList));
      const gone = issues
        .listNames(projectList(''))
        .filter((list) => !kept.has(list));
      for (const list of gone) {
        issues.dropList(list);
        // Opened again later, it's fetched anew rather than counted fresh.
        syncState.forget(topics.list(list));
        projectTopics.delete(topics.list(list));
      }
      if (gone.length > 0) sync.changed(gone.map((list) => topics.list(list)));
    },
  };
}
