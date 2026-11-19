import { projectDoneList, projectList } from '../../../shared/data/queries';
import { topics, type Topic } from '../../../shared/data/topics';
import { fetchProjectDone, fetchProjectIssues } from '../../jira';
import type { TopicDeps } from '../deps';

/** One project's list topic: `list:project:PAY`. */
export const PROJECT_PREFIX = `list:${projectList('')}`;

/**
 * How long a project's done issues stand before its next sync asks again:
 * they change rarely, and there may be a thousand of them.
 */
export const PROJECT_DONE_FRESH_FOR = 6 * 60 * 60_000;

/** A Jira project key: letters first, then letters, digits or `_`. */
export const PROJECT_KEY = /^[A-Z][A-Z0-9_]*$/;

/**
 * One topic per project (`list:project:PAY`): everything in it, every type,
 * whoever it's assigned to (its page), fetched when the page reads it and
 * kept warm after that, as an epic's list is. Its done issues past the keep
 * window (`project-done:PAY`, the page's figures and burn-up) come with it,
 * at most every `PROJECT_DONE_FRESH_FOR`.
 */
export function registerProjectTopics(
  deps: Pick<
    TopicDeps,
    'client' | 'issues' | 'site' | 'sync' | 'syncState' | 'stores'
  >,
) {
  const { issues, site, sync, syncState, stores } = deps;
  const projectTopics = new Set<Topic>();
  /** When each project's done issues were fetched, and how many came. */
  const doneFetched = new Map<string, { at: number; count: number }>();
  const doneDue = (key: string) => {
    const last = doneFetched.get(key);
    if (!last || Date.now() - last.at >= PROJECT_DONE_FRESH_FOR) return true;
    // Cleared since (Clear data): an empty list isn't stored at all.
    return (
      last.count > 0 &&
      !issues.listNames(projectDoneList(key)).includes(projectDoneList(key))
    );
  };
  sync.registerFamily(PROJECT_PREFIX, (topic) => {
    projectTopics.add(topic);
    return async (stale) => {
      const client = deps.client();
      const key = topic.slice(PROJECT_PREFIX.length);
      if (!client || !PROJECT_KEY.test(key)) return;
      await site.loadFields(client);
      const extra = site.extraIssueFields();
      const [rows, done] = await Promise.all([
        fetchProjectIssues(
          client,
          key,
          stores.get('app.preferences').keepDays,
          extra,
        ),
        doneDue(key) ? fetchProjectDone(client, key, extra) : null,
      ]);
      if (stale()) return;
      issues.replaceList(projectList(key), rows);
      if (done) {
        issues.replaceList(projectDoneList(key), done);
        doneFetched.set(key, { at: Date.now(), count: done.length });
      }
    };
  });

  return {
    projectTopics,
    /**
     * Keeps the issue lists of these projects only (the followed ones, the
     * page shown); the others go, done issues too, with the issues no other
     * list holds.
     */
    keepProjectLists(keys: readonly string[]) {
      const kept = new Set(keys);
      const keyOf = (list: string) => list.slice(list.indexOf(':') + 1);
      const gone = issues
        .listNames(projectList(''))
        .filter((list) => !kept.has(keyOf(list)));
      const goneDone = issues
        .listNames(projectDoneList(''))
        .filter((list) => !kept.has(keyOf(list)));
      for (const list of goneDone) {
        issues.dropList(list);
        doneFetched.delete(keyOf(list));
      }
      for (const list of gone) {
        issues.dropList(list);
        doneFetched.delete(keyOf(list));
        // Opened again later, it's fetched anew rather than counted fresh.
        syncState.forget(topics.list(list));
        projectTopics.delete(topics.list(list));
      }
      if (gone.length > 0) sync.changed(gone.map((list) => topics.list(list)));
    },
  };
}
