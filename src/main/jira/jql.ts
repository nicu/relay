import { isApiError } from 'jira.js';
import type { IssueRow } from '../db/issues';
import type { JiraClient } from './client';
import {
  changedIssuesJql,
  projectDoneJql,
  projectIssuesJql,
} from '../../shared/involvement';
import { LIST_MAX } from '../../shared/list-membership';
import { ISSUE_FIELDS, toIssueRow } from './issues';

const PAGE_SIZE = 100;

/** Issues matching a JQL query, in Jira's order, at most `limit` of them. */
export async function searchJql(
  client: JiraClient,
  jql: string,
  limit: number,
  /** Extra fields to keep in `raw` (the test steps field). */
  extraFields: string[] = [],
): Promise<IssueRow[]> {
  const rows: IssueRow[] = [];
  let nextPageToken: string | undefined;
  do {
    const page = await client.issueSearch.searchIssues({
      jql,
      fields: [...ISSUE_FIELDS, ...extraFields],
      maxResults: Math.min(PAGE_SIZE, limit - rows.length),
      nextPageToken,
    });
    for (const issue of page.issues ?? []) {
      const row = toIssueRow(issue);
      if (row) rows.push(row);
    }
    nextPageToken = page.isLast ? undefined : (page.nextPageToken ?? undefined);
  } while (nextPageToken && rows.length < limit);
  return rows.slice(0, limit);
}

/**
 * One page of a search, its rows and the token for the next (none: the
 * last), for reads that store as they go.
 */
export async function searchJqlPage(
  client: JiraClient,
  jql: string,
  nextPageToken: string | undefined,
  extraFields: string[] = [],
): Promise<{ rows: IssueRow[]; next: string | undefined }> {
  const page = await client.issueSearch.searchIssues({
    jql,
    fields: [...ISSUE_FIELDS, ...extraFields],
    maxResults: PAGE_SIZE,
    nextPageToken,
  });
  const rows: IssueRow[] = [];
  for (const issue of page.issues ?? []) {
    const row = toIssueRow(issue);
    if (row) rows.push(row);
  }
  return {
    rows,
    next: page.isLast ? undefined : (page.nextPageToken ?? undefined),
  };
}

/**
 * Jira's own words when it refused the query itself (a 400: syntax, unknown
 * fields or values), or null for any other failure.
 */
export function jqlSyntaxError(error: unknown): string | null {
  if (!isApiError(error) || error.status !== 400) return null;
  const body = error.body as { errorMessages?: unknown } | undefined;
  const messages = Array.isArray(body?.errorMessages)
    ? body.errorMessages.filter((m): m is string => typeof m === 'string')
    : [];
  return messages.length ? messages.join(' ') : error.message;
}

/** `"…"` for JQL: backslashes and quotes escaped. */
export const jqlString = (text: string) =>
  `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/**
 * One issue by key, as typed (⌘K's "Look up … in Jira"): `key = "X"`. Null
 * when Jira has no such issue or the user can't see it, which Jira reports
 * as a refused query (400), like any text that isn't a key.
 */
export async function lookupIssueKey(
  client: JiraClient,
  key: string,
  extraFields: string[] = [],
): Promise<IssueRow | null> {
  try {
    const [row] = await searchJql(
      client,
      `key = ${jqlString(key)}`,
      1,
      extraFields,
    );
    return row ?? null;
  } catch (error) {
    if (jqlSyntaxError(error) !== null) return null;
    throw error;
  }
}

/** At most this many issues in one epic: enough for any epic, and a stop. */
const EPIC_MAX = 500;

/**
 * Every issue in an epic, whoever it's assigned to (the epic page):
 * `parent = KEY`, which covers company- and team-managed epics on Jira
 * Cloud alike. Oldest first, as the epic was planned.
 */
export async function fetchEpicChildren(
  client: JiraClient,
  key: string,
  extraFields: string[] = [],
): Promise<IssueRow[]> {
  return searchJql(
    client,
    `parent = ${jqlString(key)} ORDER BY created ASC`,
    EPIC_MAX,
    extraFields,
  );
}

/** Epics asked for in one search (`fetchEpicsChildren`). */
export const EPICS_PER_SEARCH = 40;

/**
 * Every issue in each of these epics, in one search (`parent in (…)`),
 * by epic: a project's Roadmap asks for dozens at once, and one search
 * answers them all rather than one each. Each epic's oldest first, at most
 * `EPIC_MAX`; an epic with no issues has an empty list.
 */
export async function fetchEpicsChildren(
  client: JiraClient,
  keys: readonly string[],
  extraFields: string[] = [],
): Promise<Map<string, IssueRow[]>> {
  const rows = await searchJql(
    client,
    `parent in (${keys.map(jqlString).join(', ')}) ORDER BY created ASC`,
    EPIC_MAX * keys.length,
    extraFields,
  );
  const byEpic = new Map<string, IssueRow[]>(keys.map((key) => [key, []]));
  for (const row of rows) {
    const list = byEpic.get(row.parent_key ?? row.epic_key ?? '');
    if (list && list.length < EPIC_MAX) list.push(row);
  }
  return byEpic;
}

/** At most this many issues on a project's page: the newest, and a stop. */
const PROJECT_MAX = 500;

/**
 * Everything in one project (its page), whoever it's assigned to, every
 * type (epics and subtasks too): open, or changed within the keep window.
 */
export async function fetchProjectIssues(
  client: JiraClient,
  projectKey: string,
  keepDays: number,
  extraFields: string[] = [],
): Promise<IssueRow[]> {
  return searchJql(
    client,
    projectIssuesJql(projectKey, keepDays),
    PROJECT_MAX,
    extraFields,
  );
}

/** At most this many issues in one release: the newest, and a stop. */
const RELEASE_MAX = 1000;

/** JQL: every issue in a release, by the names it goes by; null: none known. */
export const releaseIssuesJql = (names: readonly string[]) =>
  names.length === 0
    ? null
    : `fixVersion in (${names.map(jqlString).join(', ')}) ORDER BY updated DESC`;

/**
 * Every issue in one release, across every project the user can browse
 * (Jira limits it to those), done ones too: a release's page. No names, no
 * request.
 */
export async function fetchReleaseIssues(
  client: JiraClient,
  names: readonly string[],
  extraFields: string[] = [],
): Promise<IssueRow[]> {
  const jql = releaseIssuesJql(names);
  return jql ? searchJql(client, jql, RELEASE_MAX, extraFields) : [];
}

/** At most this many done issues per project: the most recently resolved. */
const PROJECT_DONE_MAX = 1000;

/**
 * Every done issue in one project, epics and subtasks aside, older than the
 * keep window too: its page's figures and burn-up, which the project list
 * alone would undercount.
 */
export async function fetchProjectDone(
  client: JiraClient,
  projectKey: string,
  extraFields: string[] = [],
): Promise<IssueRow[]> {
  return searchJql(
    client,
    projectDoneJql(projectKey),
    PROJECT_DONE_MAX,
    extraFields,
  );
}

/** The open epics of these projects, oldest first, as they were planned. */
export async function fetchProjectEpics(
  client: JiraClient,
  projects: readonly string[],
  extraFields: string[] = [],
): Promise<IssueRow[]> {
  if (projects.length === 0) return [];
  return searchJql(
    client,
    `project in (${projects.map(jqlString).join(', ')}) AND type = Epic AND statusCategory != Done ORDER BY created ASC`,
    LIST_MAX.epics,
    extraFields,
  );
}

/** Pages of changes read before reading the lists whole is as cheap. */
const CHANGED_PAGES = 3;

/**
 * Every issue changed since `since` that My work, Triage or Epics may hold
 * or have held. Null past `CHANGED_PAGES`: the lists are read whole.
 */
export async function fetchChangedIssues(
  client: JiraClient,
  projects: readonly string[],
  since: number,
  extraFields: string[] = [],
): Promise<IssueRow[] | null> {
  const jql = changedIssuesJql(projects.map(jqlString), since);
  const rows: IssueRow[] = [];
  let nextPageToken: string | undefined;
  for (let page = 0; page < CHANGED_PAGES; page++) {
    const found = await client.issueSearch.searchIssues({
      jql,
      fields: [...ISSUE_FIELDS, ...extraFields],
      maxResults: PAGE_SIZE,
      nextPageToken,
    });
    for (const issue of found.issues ?? []) {
      const row = toIssueRow(issue);
      if (row) rows.push(row);
    }
    nextPageToken = found.isLast
      ? undefined
      : (found.nextPageToken ?? undefined);
    if (!nextPageToken) return rows;
  }
  return null;
}

/**
 * Open issues in these projects that nobody is assigned and no epic holds
 * (subtasks always have a parent), newest first: work to pick up.
 */
export async function fetchTriage(
  client: JiraClient,
  projects: readonly string[],
  extraFields: string[] = [],
): Promise<IssueRow[]> {
  if (projects.length === 0) return [];
  return searchJql(
    client,
    `project in (${projects.map(jqlString).join(', ')}) AND assignee is EMPTY AND parent is EMPTY AND type != Epic AND statusCategory != Done ORDER BY created DESC`,
    LIST_MAX.triage,
    extraFields,
  );
}

/**
 * Issues whose text matches (`text ~`: summary, description, environment,
 * comments and text custom fields; not keys), newest first, every word as
 * typed and the last as a prefix (`search.jira { typing }`, ⌘P).
 */
export async function searchJiraText(
  client: JiraClient,
  text: string,
  limit: number,
  extraFields: string[] = [],
): Promise<IssueRow[]> {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const query = `${words.join(' ')}*`;
  return searchJql(
    client,
    `text ~ ${jqlString(query)} ORDER BY updated DESC`,
    limit,
    extraFields,
  );
}
