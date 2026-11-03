// ⌘P's decisions: which issues pass its tab filter, what a typed number or
// key jumps to, and what opening a row runs.

import type { SearchPills } from './issue-search';
import { isIssueKey } from './issue-key';
import type { PaletteCall } from './palette';
import type { Issue, IssueSearchResult } from './data/models';
import type { IssueTab, TabsView } from './tabs';

/** Which issues show: all, or only those with a tab (or pinned). */
export type TabFilter = 'all' | 'open' | 'pinned';

/** Whether an issue, with its tab if it has one, passes the filter. */
export function passesTabFilter(filter: TabFilter, tab: IssueTab | undefined) {
  return (
    filter === 'all' ||
    (filter === 'open' && !!tab) ||
    (filter === 'pinned' && !!tab?.pinned)
  );
}

const NUMBER = /^\d+$/;

/**
 * What a bare number jumps to in `project`: the issue, when it's known, else
 * its key as a guess, offered only while no found issue has that number
 * (PAY-404 for 404).
 */
export function numberJump<Issue extends { key: string }>(
  needle: string,
  project: string | undefined,
  known: Readonly<Record<string, Issue>>,
  found: readonly Issue[] | undefined,
): { issue: Issue } | { key: string } | null {
  if (!NUMBER.test(needle) || !project) return null;
  const key = `${project}-${needle}`;
  const issue = known[key] ?? found?.find((other) => other.key === key);
  if (issue) return { issue };
  return found?.some((other) => other.key.endsWith(`-${needle}`))
    ? null
    : { key };
}

/** A whole key typed that no row shows yet: one to go to anyway. */
export function typedKeyJump(needle: string, shown: ReadonlySet<string>) {
  const key = needle.toUpperCase();
  return isIssueKey(key) && !shown.has(key) ? key : null;
}

/** How a row is opened: shown, a tab in the background, or in Jira. */
export type OpenHow = 'show' | 'background' | 'jira';

/** What opening `key` runs; the spotlight shows it in the main window. */
export function openIssueCall(
  key: string,
  how: OpenHow,
  { standalone, groupId }: { standalone: boolean; groupId?: string },
): PaletteCall {
  if (how === 'jira') return { id: 'issue.openInBrowser', params: { key } };
  if (how === 'background')
    return { id: 'tabs.open', params: { key, groupId } };
  return standalone
    ? { id: 'spotlight.openIssue', params: { key } }
    : { id: 'issue.open', params: { key, groupId } };
}

const MAX_RECENT = 8;
const MAX_MINE = 6;
const MAX_MATCHES = 12;

/** What ⌘P lists with nothing searched: the tab filter's, or Recent and My work. */
export type BrowseIssues =
  | { kind: 'tabs'; filter: 'open' | 'pinned'; tabs: Issue[] }
  | { kind: 'recent'; recent: Issue[]; mine: Issue[] };

/**
 * ⌘P with nothing searched. With the tab filter on, the issues it lets
 * through (In tabs: every tab; Pinned: the pinned ones), in the sidebar's
 * order; else the recently opened issues, then My work's open ones not
 * already among them. Not done leaves out the done ones of either.
 */
export function browseIssues(
  view: Pick<TabsView, 'tabs' | 'recent' | 'issues'>,
  assigned: readonly Issue[],
  {
    filter = 'all',
    notDone = false,
  }: { filter?: TabFilter; notDone?: boolean } = {},
): BrowseIssues {
  const stored = (key: string) => view.issues[key];
  const kept = (issue: Issue | undefined): issue is Issue =>
    !!issue && (!notDone || issue.status.category !== 'done');
  if (filter !== 'all') {
    const tabs = view.tabs
      .filter((tab) => passesTabFilter(filter, tab))
      .map((tab) => stored(tab.key))
      .filter(kept);
    return { kind: 'tabs', filter, tabs };
  }
  const recent = view.recent
    .map((r) => stored(r.key))
    .filter(kept)
    .slice(0, MAX_RECENT);
  const shown = new Set(recent.map((issue) => issue.key));
  const mine = assigned
    .filter((i) => i.status.category !== 'done' && !shown.has(i.key))
    .slice(0, MAX_MINE);
  return { kind: 'recent', recent, mine };
}

/**
 * Whether ⌘P searches: something typed, or a pill that needs a search (a
 * scope, a person). Not done and the tab filter alone browse.
 */
export const quickOpenSearches = (needle: string, pills: SearchPills) =>
  !!needle || !!pills.scope || Object.keys(pills.people).length > 0;

/** A Go to row: a known issue, or a key to try. */
export type IssueJump<I extends Issue = Issue> = { issue: I } | { key: string };

/**
 * ⌘P searching: what it jumps to (a bare number's issue, a whole key typed),
 * the stored matches, then Jira's for the same text; each issue once, all
 * through the tab filter.
 */
export function searchIssueResults({
  needle,
  filter,
  project,
  tabs,
  view,
  found,
  jira,
}: {
  needle: string;
  filter: TabFilter;
  /** The project a bare number belongs to. */
  project: string | undefined;
  tabs: ReadonlyMap<string, IssueTab>;
  view: Pick<TabsView, 'issues'>;
  found: readonly IssueSearchResult[] | undefined;
  /** Jira's matches, for the query it was asked. */
  jira: { query: string; issues: readonly Issue[] } | undefined;
}): {
  jumps: IssueJump<Issue | IssueSearchResult>[];
  best: IssueSearchResult[];
  jira: Issue[];
} {
  const passes = (issue: Issue) => passesTabFilter(filter, tabs.get(issue.key));
  const jumps: IssueJump<Issue | IssueSearchResult>[] = [];
  const jump = numberJump<Issue | IssueSearchResult>(
    needle,
    project,
    view.issues,
    found,
  );
  if (jump) jumps.push(jump);
  const keyOf = (j: IssueJump) => ('issue' in j ? j.issue.key : j.key);
  const jumped = new Set(jumps.map(keyOf));
  const best = (found ?? [])
    .filter((issue) => !jumped.has(issue.key) && passes(issue))
    .slice(0, MAX_MATCHES);
  const shown = new Set([...jumped, ...best.map((issue) => issue.key)]);
  const typedKey = typedKeyJump(needle, shown);
  if (typedKey) {
    jumps.push({ key: typedKey });
    shown.add(typedKey);
  }
  const remote =
    jira?.query === needle
      ? jira.issues.filter((issue) => !shown.has(issue.key) && passes(issue))
      : [];
  return { jumps, best, jira: remote };
}
