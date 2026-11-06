import type { Issue, JqlSearchResult } from '../../shared/data/models';
import { parseJql, type JqlQuery } from '../../shared/jql';
import { topics } from '../../shared/data/topics';
import { draftKey, draftNumber, isLocalIssueKey } from '../../shared/new-issue';
import { keepWindow } from '../../shared/settings';
import type { IssueRepository } from '../db/issues';
import type { PeopleRepository } from '../db/people';
import type { SearchRepository } from '../db/search';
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
/** `issues.jqlSearch` within a view's issues: at most this many. */
const JQL_WITHIN_MAX = 1000;
/** The `jql` list keeps this many results across searches, newest first. */
const JQL_KEEP = 500;
/** `issues.textSearch`: results per search by default, and at most. */
const TEXT_LIMIT = 8;
const TEXT_MAX = 50;
const TEXT_OFFLINE = 'Jira is offline; only stored issues can be searched.';

const JQL_OFFLINE = 'Jira is offline; only the stored issues can be searched.';

/** Jira refused the query itself. */
class JiraRefused extends Error {}
/** Jira couldn't be reached. */
class JiraOffline extends Error {}

/** A query Relay can't read, said with where. */
function localError(
  jql: string,
  error: { message: string; start: number; end: number },
) {
  const at = jql.slice(error.start, error.end);
  return `Relay couldn't read that JQL: ${error.message}${at ? ` (at “${at}”, character ${error.start + 1})` : ''}`;
}

/**
 * The query kept to some keys, for Jira: `(where) AND key in (...) ORDER
 * BY ...`. Drafts and new issues aren't Jira's; null when no key is left.
 */
export function jqlWithin(
  jql: string,
  query: JqlQuery | null,
  keys: readonly string[],
): string | null {
  const jiras = keys.filter((key) => !isLocalIssueKey(key));
  if (jiras.length === 0) return null;
  const end = query?.whereEnd ?? jql.length;
  const where = jql.slice(0, end).trim();
  const order = jql.slice(end).trim();
  const inKeys = `key in (${jiras.join(', ')})`;
  return [where ? `(${where}) AND ${inKeys}` : inKeys, order]
    .filter(Boolean)
    .join(' ');
}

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
  search: Pick<SearchRepository, 'jql'>;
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
    search,
    people,
    settings,
    stores,
    sync,
    site,
  } = deps;

  const expireSearched = (now: number) =>
    issues.expire(
      'searched',
      now - keepWindow(stores.get('app.preferences')),
      SEARCHED_CAP,
    );

  /** JQL on Jira itself, its results kept as the `jql` list; null for none. */
  const askJira = async (jql: string | null, max: number) => {
    if (jql === null) return null;
    const jira = client();
    if (!jira) throw new Error('Not connected to Jira.');
    if (!online()) throw new JiraOffline(JQL_OFFLINE);
    await site.loadFields(jira);
    let rows;
    try {
      rows = await searchJql(jira, jql, max, site.extraIssueFields());
    } catch (error) {
      if (isOfflineError(error)) throw new JiraOffline(JQL_OFFLINE);
      const syntax = jqlSyntaxError(error);
      if (syntax) {
        throw new JiraRefused(
          `Jira didn't run that JQL: ${syntax} Check the query's syntax and field names.`,
        );
      }
      throw error;
    }
    issues.prependToList('jql', rows, JQL_KEEP);
    sync.changed([topics.list('jql')]);
    const found = issues.byKeys(rows.map((row) => row.key));
    return { issues: rows.flatMap((row) => found.get(row.key) ?? []) };
  };

  return {
    /** Looked-up issues: the keep window after each was last opened, at most 200. */
    expireSearched,

    /**
     * JQL, answered locally when the stored copy can (docs/data-layer.md ›
     * JQL), else by Jira. `source`: `auto` (the default) asks Jira only when
     * a clause is Jira's (`partial`), the stored copy has nothing (an issue
     * it doesn't hold yet), or the query is one Relay can't read, and only
     * online; `local` never asks; `jira` always does (online only). `within`
     * keeps to those keys (a view's issues). Jira's results are stored as
     * the `jql` list (newest searches first, up to JQL_KEEP, so get_issue
     * can still answer for earlier results) and answered from SQLite.
     */
    async jqlSearch(
      jql: string,
      options: {
        limit?: number;
        within?: readonly string[];
        source?: 'auto' | 'local' | 'jira';
      } = {},
    ): Promise<JqlSearchResult> {
      const { within, source = 'auto' } = options;
      // A view's issues may be more than a search's.
      const max = clampLimit(
        options.limit,
        JQL_LIMIT,
        within
          ? Math.min(JQL_WITHIN_MAX, Math.max(JQL_MAX, within.length))
          : JQL_MAX,
      );
      const local = search.jql(jql, { limit: max, within });
      const reachable = !!client() && online();
      const ask =
        source === 'jira' ||
        (source === 'auto' &&
          reachable &&
          (local.partial || local.error !== null || local.issues.length === 0));
      if (!ask) {
        if (local.error) throw new Error(localError(jql, local.error));
        return local;
      }
      const parsed = parseJql(jql);
      let rows;
      try {
        rows = await askJira(
          within
            ? jqlWithin(jql, parsed.ok ? parsed.query : null, within)
            : jql,
          max,
        );
      } catch (error) {
        // Offline after all: what the stored copy has.
        if (source === 'auto' && !local.error && error instanceof JiraOffline)
          return local;
        if (local.error && !(error instanceof JiraRefused)) {
          throw new Error(localError(jql, local.error));
        }
        throw error instanceof JiraRefused && local.error
          ? new Error(`${error.message} ${localError(jql, local.error)}`)
          : error;
      }
      // Only drafts and new issues to keep to: the stored copy is all there is.
      if (rows === null) return local;
      return {
        issues: rows.issues,
        more: rows.issues.length >= max,
        partial: false,
        // Why Jira was asked, when it was for these.
        unsupported: local.unsupported,
        error: null,
        source: 'jira',
      };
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
