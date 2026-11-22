import { topics } from '../../../shared/data/topics';
import type { IssueListView } from '../../../shared/data/queries';
import type { KeptList } from '../../../shared/list-membership';
import { transaction } from '../../db/database';
import type { IssueRow } from '../../db/issues';
import {
  fetchAssignedIssues,
  fetchProjectEpics,
  fetchTriage,
  type JiraClient,
} from '../../jira';
import { wasRateLimited } from '../../jira/requests';
import type { TopicDeps } from '../deps';
import { createListChanges } from '../list-changes';
import { nextPass, passed, readPasses } from '../passes';

/** The epic types' ids, as the Epics list's full reads found them. */
const EPIC_TYPES = 'epicTypes';

/** One list as it's read and stored. */
interface Kept {
  /** What it's asked for: another is read whole. */
  scope: () => string;
  read: (client: JiraClient, fields: string[]) => Promise<IssueRow[]>;
  store: (rows: IssueRow[]) => void;
  /** Other lists whose issues' copies follow what changed. */
  alsoCopiedIn?: IssueListView[];
  /** Synced either way. */
  after?: (wrote: boolean) => void;
}

/**
 * The lists every sync keeps: My work, Triage and the sidebar's epics. A
 * full pass reads each whole; between, one search of what changed keeps
 * them (list-changes.ts).
 */
export function registerListTopics(deps: TopicDeps) {
  const { sync, stores, issues, db, cache, settings, syncState } = deps;
  const changes = createListChanges(deps);
  const keepDays = () => stores.get('app.preferences').keepDays;

  const register = (list: KeptList, kept: Kept) => {
    const topic = topics.list(list);
    sync.register(topic, async (stale, forced) => {
      const client = deps.client();
      if (!client) return;
      const began = Date.now();
      await deps.site.loadFields(client);
      const fields = deps.site.extraIssueFields();
      const projects = stores.get('jira.projects');
      const days = keepDays();
      const scope = `${kept.scope()}|${fields.join()}`;
      const cursor = syncState.cursor(topic);
      const passes = readPasses(cursor);
      const me = settings.get('jira.account')?.id;
      const pass = nextPass(passes, { now: began, forced, scope });

      const whole =
        pass.full ||
        !me ||
        !syncState.get(topic).lastSyncedAt ||
        // Forgotten by signing out: Triage and Epics can't tell an epic.
        (list !== 'assigned' && !cache.asked(EPIC_TYPES));
      const changed = whole
        ? null
        : await changes.changedSince(client, pass.since);
      if (stale()) return;
      let wrote = true;
      if (changed && me) {
        wrote = changes.keep(
          list,
          changed,
          {
            me,
            projects: new Set(projects),
            keepDays: days,
            epicTypes: new Set(cache.last<string[]>(EPIC_TYPES)),
            now: began,
          },
          kept.alsoCopiedIn,
        );
      } else {
        const rows = await kept.read(client, fields);
        if (stale()) return;
        kept.store(rows);
      }
      // Not past what a rate limit held.
      if (!wasRateLimited())
        syncState.setCursor(
          topic,
          passed(passes, { at: began, full: !changed || !me, scope }),
        );
      kept.after?.(wrote);
    });
  };

  register('assigned', {
    scope: () => String(keepDays()),
    read: (client, fields) => fetchAssignedIssues(client, keepDays(), fields),
    store: (rows) =>
      // My work is part of the involved set, whichever list syncs first.
      transaction(db, () => {
        issues.replaceList('assigned', rows);
        issues.addToList('involved', rows);
      }),
    alsoCopiedIn: ['involved', 'mentioned'],
    // The engine announces `assigned` itself; the involved list changed too.
    after: (wrote) => {
      if (wrote) sync.changed([topics.list('involved')]);
    },
  });

  /**
   * A list of the site's projects' issues: what's kept answers for the
   * projects it was read for, so only one that just appeared reads it
   * inside the window.
   */
  const ofProjects = (
    list: KeptList,
    fetch: (
      client: JiraClient,
      projects: string[],
      fields: string[],
    ) => Promise<IssueRow[]>,
    store: (rows: IssueRow[]) => void,
  ) => {
    const topic = topics.list(list);
    const id = `projects:${topic}`;
    let readFor: string[] = [];
    register(list, {
      scope: () => {
        readFor = stores.get('jira.projects');
        return readFor.join();
      },
      read: (client, fields) => fetch(client, readFor, fields),
      store,
      after: () => cache.mark(id, readFor),
    });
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
  ofProjects('triage', fetchTriage, (rows) =>
    issues.replaceList('triage', rows),
  );
  // The sidebar's epics: every open epic of the site's projects.
  ofProjects('epics', fetchProjectEpics, (rows) => {
    issues.replaceList('epics', rows);
    const found = new Set(cache.last<string[]>(EPIC_TYPES));
    for (const row of rows) {
      const { fields } = JSON.parse(row.raw) as {
        fields?: { issuetype?: { id?: string } };
      };
      if (fields?.issuetype?.id) found.add(fields.issuetype.id);
    }
    cache.mark(EPIC_TYPES, [...found]);
  });
}
