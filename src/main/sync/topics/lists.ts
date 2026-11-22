import { topics, type Topic } from '../../../shared/data/topics';
import { transaction } from '../../db/database';
import type { IssueRow } from '../../db/issues';
import {
  fetchAssignedIssues,
  fetchProjectEpics,
  fetchTriage,
  type JiraClient,
} from '../../jira';
import type { TopicDeps } from '../deps';

/**
 * The lists every sync keeps whole: My work, Triage and the sidebar's epics.
 * Each reads one list's rows; `store` writes them while the sync still counts.
 */
export function registerListTopics(deps: TopicDeps) {
  const { sync, stores, issues, db, cache } = deps;
  const list = (
    topic: Topic,
    read: (client: JiraClient, fields: string[]) => Promise<IssueRow[]>,
    store: (rows: IssueRow[]) => void,
  ) =>
    sync.register(topic, async (stale) => {
      const client = deps.client();
      if (!client) return;
      await deps.site.loadFields(client);
      const rows = await read(client, deps.site.extraIssueFields());
      if (stale()) return;
      store(rows);
    });

  list(
    topics.list('assigned'),
    (client, fields) =>
      fetchAssignedIssues(
        client,
        stores.get('app.preferences').keepDays,
        fields,
      ),
    (rows) => {
      // My work is part of the involved set, whichever list syncs first.
      transaction(db, () => {
        issues.replaceList('assigned', rows);
        issues.addToList('involved', rows);
      });
      // The engine announces `assigned` itself; the involved list changed too.
      sync.changed([topics.list('involved')]);
    },
  );

  /**
   * A list of the site's projects' issues: what's kept answers for the
   * projects it was read for, so only one that just appeared reads it
   * inside the window.
   */
  const ofProjects = (
    topic: Topic,
    fetch: (
      client: JiraClient,
      projects: string[],
      fields: string[],
    ) => Promise<IssueRow[]>,
    store: (rows: IssueRow[]) => void,
  ) => {
    const id = `projects:${topic}`;
    let readFor: string[] = [];
    list(
      topic,
      (client, fields) => {
        readFor = stores.get('jira.projects');
        return fetch(client, readFor, fields);
      },
      (rows) => {
        store(rows);
        cache.mark(id, readFor);
      },
    );
    stores.subscribe((changed) => {
      if (changed !== 'jira.projects') return;
      void sync.refreshUnread(topic, () => {
        const had = cache.last<string[]>(id) ?? [];
        return stores.get('jira.projects').some((key) => !had.includes(key));
      });
    });
  };

  // Triage: open issues in the site's projects, unassigned and in no
  // epic (docs/plans/projects.md).
  ofProjects(topics.list('triage'), fetchTriage, (rows) =>
    issues.replaceList('triage', rows),
  );
  // The sidebar's epics: every open epic of the site's projects.
  ofProjects(topics.list('epics'), fetchProjectEpics, (rows) =>
    issues.replaceList('epics', rows),
  );
}
