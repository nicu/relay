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
  const { sync, stores, issues, db } = deps;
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

  // Triage: open issues in the followed projects, unassigned and in no
  // epic (docs/plans/projects.md), read again when the projects change.
  const triage = topics.list('triage');
  list(
    triage,
    (client, fields) =>
      fetchTriage(client, stores.get('projects.followed'), fields),
    (rows) => issues.replaceList('triage', rows),
  );
  // The sidebar's epics: every open epic of the followed projects, read
  // again when the projects change, as Triage is.
  const projectEpics = topics.list('epics');
  list(
    projectEpics,
    (client, fields) =>
      fetchProjectEpics(client, stores.get('projects.followed'), fields),
    (rows) => issues.replaceList('epics', rows),
  );
  stores.subscribe((id) => {
    if (id !== 'projects.followed') return;
    void sync.refresh(triage, { force: true });
    void sync.refresh(projectEpics, { force: true });
  });
}
