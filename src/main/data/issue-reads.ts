import type { Issue } from '../../shared/data/models';
import { topics } from '../../shared/data/topics';
import { draftKey, draftNumber, isLocalIssueKey } from '../../shared/new-issue';
import { keepWindow } from '../../shared/settings';
import type { IssueRepository, IssueRow } from '../db/issues';
import { searchFreeText } from '../../shared/issue-search';
import { SEARCH_JIRA_LIMIT, SEARCH_JIRA_MAX } from '../../shared/search-page';
import type { PeopleRepository } from '../db/people';
import type { Settings } from '../db/settings';
import {
  isOfflineError,
  jqlSyntaxError,
  lookupIssueKey,
  searchJiraText,
  searchJql,
} from '../jira';
import type { ClientSource, Stores } from '../sync/deps';
import type { SyncEngine } from '../sync/engine';
import { ISSUE_ROW_TOPICS } from '../sync/relations';
import type { SiteData } from '../sync/site-data';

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
  sync: Pick<SyncEngine, 'changed'>;
  site: Pick<SiteData, 'loadFields' | 'extraIssueFields'>;
  storeDetails: (
    keys: string[],
    onProgress: (done: number) => void,
    stop: () => boolean,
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
  const { client, online, issues, people, settings, stores, sync, site } = deps;

  const expireSearched = (now: number) =>
    issues.expire(
      'searched',
      now - keepWindow(stores.get('app.preferences')),
      SEARCHED_CAP,
    );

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
      await site.loadFields(jira);
      let rows;
      try {
        rows = await searchJql(jira, jql, max, site.extraIssueFields());
      } catch (error) {
        if (isOfflineError(error)) throw new Error(JQL_OFFLINE);
        const syntax = jqlSyntaxError(error);
        if (syntax) {
          throw new Error(
            `Jira didn't run that JQL: ${syntax} Check the query's syntax and field names.`,
          );
        }
        throw error;
      }
      issues.prependToList('jql', rows, JQL_KEEP);
      sync.changed([topics.list('jql')]);
      const found = issues.byKeys(rows.map((row) => row.key));
      return rows.flatMap((row) => found.get(row.key) ?? []);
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
      await site.loadFields(jira);
      let rows;
      try {
        rows = await searchJiraText(jira, text, max, site.extraIssueFields());
      } catch (error) {
        if (isOfflineError(error)) throw new Error(TEXT_OFFLINE);
        // Jira refuses some text outright (only reserved words, a lone
        // wildcard): nothing matches.
        if (jqlSyntaxError(error) !== null) return [];
        throw error;
      }
      const keys = rows.map((row) => row.key);
      const known = issues.byKeys(keys).size > 0;
      issues.upsertRows(rows);
      // Rows lists already show were refreshed; new ones are searchable.
      sync.changed(
        known ? [...ISSUE_ROW_TOPICS, topics.search()] : [topics.search()],
      );
      const found = issues.byKeys(keys);
      return keys.flatMap((key) => found.get(key) ?? []);
    },

    /**
     * The Search page's Search Jira (`search.jira`): Jira's text search
     * (`text ~`) on the query's plain words (its operators are the local
     * search's), newest first. Each issue found is stored as one looked up
     * by key is (the `searched` list, kept a while), so it is searchable
     * and opens at once; their keys, in Jira's order. Online only.
     */
    async searchJira(query: string, limit?: number) {
      const words = searchFreeText(query).trim();
      if (!words) return { keys: [] };
      const max = clampLimit(limit, SEARCH_JIRA_LIMIT, SEARCH_JIRA_MAX);
      let rows: IssueRow[];
      if (deps.jiraText) rows = deps.jiraText(words, max);
      else {
        const jira = client();
        if (!jira) throw new Error('Not connected to Jira.');
        if (!online()) throw new Error(SEARCH_OFFLINE);
        await site.loadFields(jira);
        try {
          rows = await searchJiraText(
            jira,
            words,
            max,
            site.extraIssueFields(),
          );
        } catch (error) {
          if (isOfflineError(error)) throw new Error(SEARCH_OFFLINE);
          // Text Jira refuses outright (only reserved words): nothing.
          if (jqlSyntaxError(error) !== null) return { keys: [] };
          throw error;
        }
      }
      const now = Date.now();
      for (const row of rows) issues.addAt('searched', row, now);
      expireSearched(now);
      // The `searched` list is among the rows' topics.
      sync.changed([...ISSUE_ROW_TOPICS, topics.search()]);
      return { keys: rows.map((row) => row.key) };
    },

    /**
     * An issue by key, into the `searched` list. A key Jira refuses (it
     * doesn't exist, or the user can't see it) reads as not found.
     */
    async lookup(typed: string) {
      const jira = client();
      if (!jira) throw new Error('Not connected to Jira.');
      if (!online()) throw new Error('Jira is offline.');
      const key = typed.trim().toUpperCase();
      await site.loadFields(jira);
      let row;
      try {
        row = await lookupIssueKey(jira, key, site.extraIssueFields());
      } catch (error) {
        if (isOfflineError(error)) throw new Error('Jira is offline.');
        throw error;
      }
      if (!row) return { found: false, key };
      const now = Date.now();
      issues.addAt('searched', row, now);
      expireSearched(now);
      sync.changed([topics.list('searched')]);
      return { found: true, key: row.key };
    },

    /** One issue, now, however fresh its stored copy is. */
    async refreshIssue(key: string) {
      // A draft or a new issue isn't Jira's yet: nothing to read.
      if (isLocalIssueKey(key)) return false;
      if (!online()) throw new Error('Jira is offline; try again later.');
      const stored = await deps.storeDetails(
        [key],
        () => undefined,
        () => false,
      );
      if (stored === 0) return false;
      await deps.storeExtras(key, { force: true });
      return true;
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
        const users = (await jira.userSearch.findUsers({
          query,
          maxResults: limit,
        })) as {
          accountId?: string;
          accountType?: string;
          displayName?: string;
          active?: boolean;
          avatarUrls?: Record<string, string>;
        }[];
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
        if (!isOfflineError(error)) console.warn('[jira] user search', error);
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
