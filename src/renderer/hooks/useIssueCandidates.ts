import { createElement, useMemo } from 'react';
import type { Issue } from '../../shared/data/models';
import { recentIssues, type TabsView } from '../../shared/tabs';
import { epicTone, issueTypeKind } from '../../shared/workflow';
import { useIssueList } from '../data/useIssueList';
import { findIssuesOnce } from '../data/useIssueSearch';
import { IssueTypeIcon } from '../primitives';
import type { MenuEntry } from './useContextMenu';
import { useTabsView } from './useTabs';

/** The `#` menu's field, as the other menus' (`Find someone…`). */
export const ISSUE_SEARCH = 'Find an issue…';

/** Issues the `#` menu offers before anything is typed. */
const LIST_MAX = 30;

/**
 * An issue as a menu row, the one look for issues in every menu (the `#`
 * menu, an issue's Epic ▸): its type icon as the lead (an epic's in its own
 * colour, as its swatch), then its key and summary. `checked` marks the
 * one chosen.
 */
export function issueMenuEntry(
  issue: { key: string; summary: string; type: string },
  run: () => void,
  checked?: boolean,
): MenuEntry {
  const kind = issueTypeKind(issue.type);
  return {
    label: issue.summary,
    lead: createElement(IssueTypeIcon, {
      kind,
      label: issue.type,
      tone: kind === 'epic' ? epicTone(issue.key) : undefined,
    }),
    issueKey: issue.key,
    checked,
    run,
  };
}

/** The recently open issues, then My work's still open. */
export function candidateIssues(tabs: TabsView, assigned: readonly Issue[]) {
  const seen = new Set<string>();
  const list: Issue[] = [];
  const add = (issue: Issue | undefined) => {
    if (!issue || seen.has(issue.key) || list.length >= LIST_MAX) return;
    seen.add(issue.key);
    list.push(issue);
  };
  for (const recent of recentIssues(tabs)) add(tabs.issues[recent.key]);
  for (const issue of assigned) {
    if (issue.status.category !== 'done') add(issue);
  }
  return list;
}

/**
 * The issues a `#` in an Assistant box offers: the recently open ones
 * first, then My work's still open; typing searches every stored issue
 * (`find`). Each is a menu row with its type icon and key.
 */
export function useIssueCandidates() {
  const tabs = useTabsView();
  const assigned = useIssueList('assigned').data;
  const issues = useMemo(
    () => candidateIssues(tabs, assigned ?? []),
    [tabs, assigned],
  );

  /** A menu row for an issue; `checked` marks the one chosen. */
  const row = (
    issue: Issue,
    pick: (issue: Issue) => void,
    checked?: boolean,
  ): MenuEntry => issueMenuEntry(issue, () => pick(issue), checked);

  /**
   * Stored issues whose key and summary hold every word typed in the
   * menu's field: what a row shows, so no full-text search (stems,
   * descriptions, comments) to rank and then throw away.
   */
  const find =
    (pick: (issue: Issue) => void) =>
    async (query: string): Promise<MenuEntry[]> =>
      (await findIssuesOnce(query, LIST_MAX)).map((issue) => row(issue, pick));

  /** How the `#` menu opens: its field, and `find` behind it. */
  const options = (pick: (issue: Issue) => void) => ({
    search: ISSUE_SEARCH,
    find: find(pick),
  });

  return { issues, row, find, options };
}
