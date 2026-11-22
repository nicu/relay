import { epicList } from '../../../shared/data/queries';
import { topics, type Topic } from '../../../shared/data/topics';
import { isIssueKey } from '../../../shared/issue-key';
import type { IssueRow } from '../../db/issues';
import { EPICS_PER_SEARCH, fetchEpicsChildren } from '../../jira';
import type { TopicDeps } from '../deps';

/** One epic's list topic: `list:epic:KEY`. */
export const EPIC_PREFIX = `list:${epicList('')}`;

/** How long epic refreshes gather before their search goes (ms). */
const GATHER_MS = 30;

/**
 * One topic per epic (`list:epic:KEY`): all its issues, whoever they're
 * assigned to, fetched when its page reads it and kept warm after that. Its
 * query sums the issues' rows (status, points) and development, so it changes
 * when one of its issues is read, and with list syncs (which refresh rows in
 * bulk). Only epics whose list is stored count.
 */
export function registerEpicTopics(
  deps: Pick<TopicDeps, 'client' | 'issues' | 'site' | 'sync' | 'syncState'>,
) {
  const { issues, site, sync, syncState } = deps;
  const epicTopics = new Set<Topic>();

  // Epics asked for together (a project's Roadmap reads dozens at once) go
  // in one search per `EPICS_PER_SEARCH`, not one each: Jira answers fewer
  // requests, and every list lands at once, so pages read again once.
  let gathering: Map<
    string,
    { resolve: (rows: IssueRow[]) => void; reject: (error: unknown) => void }[]
  > | null = null;
  const childrenOf = (key: string) =>
    new Promise<IssueRow[]>((resolve, reject) => {
      if (!gathering) {
        const batch = new Map<
          string,
          {
            resolve: (rows: IssueRow[]) => void;
            reject: (error: unknown) => void;
          }[]
        >();
        gathering = batch;
        setTimeout(() => {
          gathering = null;
          void search(batch);
        }, GATHER_MS);
      }
      const waiting = gathering.get(key) ?? [];
      waiting.push({ resolve, reject });
      gathering.set(key, waiting);
    });
  const search = async (
    batch: Map<
      string,
      {
        resolve: (rows: IssueRow[]) => void;
        reject: (error: unknown) => void;
      }[]
    >,
  ) => {
    const keys = [...batch.keys()];
    for (let i = 0; i < keys.length; i += EPICS_PER_SEARCH) {
      const chunk = keys.slice(i, i + EPICS_PER_SEARCH);
      try {
        const client = deps.client();
        if (!client) throw new Error('Not connected to Jira.');
        const found = await fetchEpicsChildren(
          client,
          chunk,
          site.extraIssueFields(),
        );
        for (const key of chunk)
          for (const one of batch.get(key) ?? [])
            one.resolve(found.get(key) ?? []);
      } catch (error) {
        for (const key of chunk)
          for (const one of batch.get(key) ?? []) one.reject(error);
      }
    }
  };

  sync.registerFamily(EPIC_PREFIX, (topic) => {
    epicTopics.add(topic);
    return async (stale) => {
      const client = deps.client();
      const key = topic.slice(EPIC_PREFIX.length);
      if (!client || !isIssueKey(key)) return;
      await site.loadFields(client);
      if (!site.knownKey(key)) return;
      const rows = await childrenOf(key);
      if (stale()) return;
      issues.replaceList(epicList(key), rows);
    };
  });

  return {
    epicTopics,
    /**
     * Keeps the issue lists of these epics only (open and recent tabs, the
     * page shown, the sidebar's); the others go, with the issues no other
     * list holds.
     */
    keepEpicLists(keys: readonly string[]) {
      const kept = new Set(keys.map(epicList));
      const gone = issues
        .listNames(epicList(''))
        // Fresh ones stay: leaving a page and coming back isn't a fetch.
        .filter(
          (list) =>
            !kept.has(list) &&
            !sync.isFresh(topics.list(list)) &&
            !sync.failureHolds(topics.list(list)),
        );
      for (const list of gone) {
        issues.dropList(list);
        // Opened again later, it's fetched anew rather than counted fresh.
        syncState.forget(topics.list(list));
        epicTopics.delete(topics.list(list));
      }
      if (gone.length > 0) sync.changed(gone.map((list) => topics.list(list)));
    },
  };
}
