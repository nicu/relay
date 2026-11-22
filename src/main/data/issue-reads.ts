import type { Issue } from '../../shared/data/models';
import { topics } from '../../shared/data/topics';
import { draftKey, draftNumber, isLocalIssueKey } from '../../shared/new-issue';
import { keepWindow } from '../../shared/settings';
import type { IssueRepository, IssueRow } from '../db/issues';
import { searchFreeText } from '../../shared/issue-search';
import { SEARCH_JIRA_LIMIT, SEARCH_JIRA_MAX } from '../../shared/search-page';
import type { PeopleRepository } from '../db/people';
import type { Settings } from '../db/settings';
import { isApiError } from 'jira.js';
import {
  isOfflineError,
  jqlSyntaxError,
  lookupIssueKey,
  searchJiraText,
  searchJql,
} from '../jira';
import type { ClientSource, Stores } from '../sync/deps';
import type { SyncEngine } from '../sync/engine';
import { CachedFailure, HOUR, type ReadCache } from '../sync/read-cache';
import { ISSUE_ROW_TOPICS } from '../sync/relations';
import type { SiteData } from '../sync/site-data';

const USER_SEARCH_FRESH_FOR = HOUR;

/** A user as Jira's search answers one. */
interface FoundUser {
  accountId?: string;
  accountType?: string;
  displayName?: string;
  active?: boolean;
  avatarUrls?: Record<string, string>;
}

/** Looked-up issues: keeps at most this many issues (each for the keep window after it was last opened). */
const SEARCHED_CAP = 200;
/** `issues.jqlSearch`: results per search by default, and at most. */
const JQL_LIMIT = 50;
const JQL_MAX = 200;
/** The `jql` list keeps this many results across searches, newest first. */
const JQL_KEEP = 500;
const JQL_OFFLINE = 'Jira is offline; use search_issues for the local cache.';
/** `issues.textSearch`: results per search by default, and at most. */
const TEXT_LIMIT = 8;
const TEXT_MAX = 50;
const TEXT_OFFLINE = 'Jira is offline; only stored issues can be searched.';
const SEARCH_OFFLINE =
  'Jira is offline, so Search Jira can’t run; stored issues are still searched.';

/** At least 1, at most `max`, and `fallback` for what isn't a number. */
export const clampLimit = (
  limit: number | undefined,
  fallback: number,
  max: number,
) => Math.min(max, Math.max(1, Math.floor(limit ?? fallback) || fallback));

interface IssueReadsDeps {
  client: ClientSource;
  online: () => boolean;
  issues: IssueRepository;
  people: PeopleRepository;
  settings: Settings;
  stores: Stores;
  sync: Pick<SyncEngine, 'changed' | 'throwHeldFailure'>;
  cache: ReadCache;
  site: Pick<SiteData, 'loadFields' | 'extraIssueFields'>;
  storeDetails: (
    keys: string[],
    onProgress: (done: number) => void,
    stop: () => boolean,
    onFailed?: (key: string, error: Error) => void,
  ) => Promise<number>;
  storeExtras: (key: string, options?: { force?: boolean }) => Promise<void>;
  /** Stands in for Jira's text search (the offline demo's). */
  jiraText?: (text: string, limit: number) => IssueRow[];
}

export type IssueReads = ReturnType<typeof createIssueReads>;

/**
 * Reads asked of Jira directly, each storing what it brings: searches,
 * lookups and one issue on demand. Online only; what they store is what
 * mutations and every other read then see.
 */
export function createIssueReads(deps: IssueReadsDeps) {
  const {
    client,
    online,
    issues,
    people,
    settings,
    stores,
    sync,
    site,
    cache,
  } = deps;

  const expireSearched = (now: number) =>
    issues.expire(
      'searched',
      now - keepWindow(stores.get('app.preferences')),
      SEARCHED_CAP,
    );

  // What a search found (typed, JQL, Search Jira, a key), what it didn't
  // and what failed all answer again inside the window, restarts included.
  /** The cached rows that lists let go since, to store again. */
  const evicted = (rows: IssueRow[]) => {
    const stored = issues.byKeys(rows.map((row) => row.key));
    return rows.filter((row) => !stored.has(row.key));
  };
  const inOrder = (keys: string[]) => {
    const found = issues.byKeys(keys);
    return keys.flatMap((key) => found.get(key) ?? []);
  };

  return {
    /** Looked-up issues: the keep window after each was last opened, at most 200. */
    expireSearched,

    /**
     * JQL straight against Jira: online only. The results are stored as the
     * `jql` list (newest searches first, up to JQL_KEEP, so get_issue can
     * still answer for earlier results) and answered from SQLite.
     */
    async jqlSearch(jql: string, limit?: number): Promise<Issue[]> {
      const jira = client();
      if (!jira) throw new Error('Not connected to Jira.');
      if (!online()) throw new Error(JQL_OFFLINE);
      const max = clampLimit(limit, JQL_LIMIT, JQL_MAX);
      const id = `jql:${max}:${jql.trim()}`;
      let asked = false;
      const read = await cache
        .read<{ rows: IssueRow[]; refused?: string }>(id, {}, async () => {
          asked = true;
          await site.loadFields(jira);
          let rows;
          try {
            rows = await searchJql(jira, jql, max, site.extraIssueFields());
          } catch (error) {
            const syntax = jqlSyntaxError(error);
            if (syntax === null) throw error;
            return { rows: [], refused: syntax };
          }
          issues.prependToList('jql', rows, JQL_KEEP);
          sync.changed([topics.list('jql')]);
          return { rows };
        })
        .catch((error: unknown) => {
          if (isOfflineError(error)) throw new Error(JQL_OFFLINE);
          throw error;
        });
      if (read.refused !== undefined) {
        throw new Error(
          `Jira didn't run that JQL: ${read.refused} Check the query's syntax and field names.`,
        );
      }
      if (!asked && evicted(read.rows).length > 0) {
        issues.prependToList('jql', evicted(read.rows), JQL_KEEP);
        sync.changed([topics.list('jql')]);
      }
      return inOrder(read.rows.map((row) => row.key));
    },

    /**
     * Free text straight against Jira (⌘P): online only. The results' rows
     * are stored (so opening one shows it at once) but join no list; the
     * next list change prunes those no list has taken in.
     */
    async textSearch(text: string, limit?: number): Promise<Issue[]> {
      const jira = client();
      if (!jira) throw new Error('Not connected to Jira.');
      if (!online()) throw new Error(TEXT_OFFLINE);
      const max = clampLimit(limit, TEXT_LIMIT, TEXT_MAX);
      const id = `text:${max}:${text.trim().toLowerCase()}`;
      let asked = false;
      const rows = await cache
        .read<IssueRow[]>(id, {}, async () => {
          asked = true;
          await site.loadFields(jira);
          let found;
          try {
            found = await searchJiraText(
              jira,
              text,
              max,
              site.extraIssueFields(),
            );
          } catch (error) {
            // Jira refuses some text outright (only reserved words, a lone
            // wildcard): nothing matches.
            if (jqlSyntaxError(error) !== null) return [];
            throw error;
          }
          const known = issues.byKeys(found.map((row) => row.key)).size > 0;
          issues.upsertRows(found);
          // Rows lists already show were refreshed; new ones are searchable.
          sync.changed(
            known ? [...ISSUE_ROW_TOPICS, topics.search()] : [topics.search()],
          );
          return found;
        })
        .catch((error: unknown) => {
          if (isOfflineError(error)) throw new Error(TEXT_OFFLINE);
          throw error;
        });
      const keys = rows.map((row) => row.key);
      if (!asked) {
        // In no list, they're pruned as lists change: stored again from here.
        const pruned = evicted(rows);
        if (pruned.length > 0) {
          issues.upsertRows(pruned);
          sync.changed([topics.search()]);
        }
      }
      return inOrder(keys);
    },

    /**
     * The Search page's Search Jira (`search.jira`): Jira's text search
     * (`text ~`) on the query's plain words (its operators are the local
     * search's), newest first. Each issue found is stored as one looked up
     * by key is (the `searched` list, kept a while), so it is searchable
     * and opens at once; their keys, in Jira's order. Online only.
     */
    async searchJira(query: string, limit?: number, again = false) {
      const words = searchFreeText(query).trim();
      if (!words) return { keys: [] };
      const max = clampLimit(limit, SEARCH_JIRA_LIMIT, SEARCH_JIRA_MAX);
      const id = `jira:${max}:${words.toLowerCase()}`;
      const jira = deps.jiraText ? null : client();
      if (!deps.jiraText) {
        if (!jira) throw new Error('Not connected to Jira.');
        if (!online()) throw new Error(SEARCH_OFFLINE);
      }
      let asked = false;
      const found = await cache
        .read<IssueRow[]>(id, { forced: again }, async () => {
          asked = true;
          let rows: IssueRow[];
          if (!jira) rows = deps.jiraText?.(words, max) ?? [];
          else {
            await site.loadFields(jira);
            try {
              rows = await searchJiraText(
                jira,
                words,
                max,
                site.extraIssueFields(),
              );
            } catch (error) {
              // Text Jira refuses outright (only reserved words): nothing.
              if (jqlSyntaxError(error) !== null) return [];
              throw error;
            }
          }
          const now = Date.now();
          for (const row of rows) issues.addAt('searched', row, now);
          expireSearched(now);
          // The `searched` list is among the rows' topics.
          sync.changed([...ISSUE_ROW_TOPICS, topics.search()]);
          return rows;
        })
        .catch((error: unknown) => {
          if (isOfflineError(error)) throw new Error(SEARCH_OFFLINE);
          throw error;
        });
      if (!asked) {
        const gone = evicted(found);
        for (const row of gone) issues.addAt('searched', row, Date.now());
        if (gone.length > 0)
          sync.changed([...ISSUE_ROW_TOPICS, topics.search()]);
      }
      return { keys: found.map((row) => row.key) };
    },

    /**
     * An issue by key, into the `searched` list. A key Jira refuses (it
     * doesn't exist, or the user can't see it) reads as not found.
     */
    async lookup(typed: string, again = false) {
      const jira = client();
      if (!jira) throw new Error('Not connected to Jira.');
      if (!online()) throw new Error('Jira is offline.');
      const key = typed.trim().toUpperCase();
      const id = `key:${key}`;
      let asked = false;
      const found = await cache
        .read<IssueRow | null>(id, { forced: again }, async () => {
          asked = true;
          await site.loadFields(jira);
          const row = await lookupIssueKey(jira, key, site.extraIssueFields());
          if (!row) return null;
          const now = Date.now();
          issues.addAt('searched', row, now);
          expireSearched(now);
          sync.changed([topics.list('searched')]);
          return row;
        })
        .catch((error: unknown) => {
          if (isOfflineError(error)) throw new Error('Jira is offline.');
          throw error;
        });
      if (!found) return { found: false, key };
      if (!asked && !issues.has(found.key)) {
        issues.addAt('searched', found, Date.now());
        sync.changed([topics.list('searched')]);
      }
      return { found: true, key: found.key };
    },

    /**
     * One issue, now, however fresh its stored copy is. `ifStale` is what
     * isn't asked by hand (a page whose issue isn't stored): found, not
     * found or failed, the last try holds for the window.
     */
    async refreshIssue(key: string, { ifStale = false } = {}) {
      // A draft or a new issue isn't Jira's yet: nothing to read.
      if (isLocalIssueKey(key)) return false;
      if (!online()) throw new Error('Jira is offline; try again later.');
      return cache.read<boolean>(
        `issue:${key}`,
        { forced: !ifStale, valid: (found) => !found || issues.has(key) },
        async () => {
          // Its own topic may have just asked.
          if (ifStale && !issues.has(key))
            sync.throwHeldFailure(topics.issue(key));
          let failure: Error | undefined;
          const stored = await deps.storeDetails(
            [key],
            () => undefined,
            () => false,
            (_key, error) => (failure = error),
          );
          if (stored === 0) {
            // Only Jira saying no is "not found"; anything else may pass.
            if (
              failure &&
              !(
                isApiError(failure) &&
                (failure.status === 404 || failure.status === 403)
              )
            )
              throw failure;
            return false;
          }
          // Moved: it answered, under another key.
          if (!issues.has(key)) return false;
          await deps.storeExtras(key, { force: !ifStale });
          return true;
        },
      );
    },

    /**
     * People to `@` mention: those the app holds first (offline too), then
     * Jira's user search; people (not apps), each once.
     */
    async searchPeople(query: string, limit = 8) {
      const found = people.search(query, limit);
      const jira = client();
      if (found.length >= limit || !query.trim() || !jira || !online())
        return found;
      try {
        const users = await cache.read<FoundUser[]>(
          `people:${limit}:${query.trim().toLowerCase()}`,
          { window: USER_SEARCH_FRESH_FOR },
          async () =>
            (await jira.userSearch.findUsers({
              query,
              maxResults: limit,
            })) as FoundUser[],
        );
        const seen = new Set(found.map((person) => person.id));
        for (const user of users) {
          if (!user.accountId || seen.has(user.accountId)) continue;
          if (user.accountType && user.accountType !== 'atlassian') continue;
          if (user.active === false) continue;
          found.push({
            id: user.accountId,
            name: user.displayName ?? user.accountId,
            avatarUrl: user.avatarUrls?.['48x48'],
          });
          seen.add(user.accountId);
        }
      } catch (error) {
        if (!isOfflineError(error) && !(error instanceof CachedFailure))
          console.warn('[jira] user search', error);
      }
      return found.slice(0, limit);
    },

    /**
     * Draft keys: D-1, D-2…, each number used once (past the drafts there
     * are, should the setting be lost).
     */
    newDraftKey() {
      const highest = Math.max(
        0,
        ...issues.listKeys(['drafts']).map(draftNumber),
      );
      const next = Math.max(settings.get('drafts.next') ?? 1, highest + 1);
      settings.set('drafts.next', next + 1);
      return draftKey(next);
    },
  };
}
