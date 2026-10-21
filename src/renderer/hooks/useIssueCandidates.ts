import { createElement, useMemo } from 'react';
import type { Issue } from '../../shared/data/models';
import { epicTone, issueTypeKind } from '../../shared/workflow';
import { useIssueList } from '../data/useIssueList';
import { searchIssuesOnce } from '../data/useIssueSearch';
import { IssueTypeIcon } from '../primitives';
import type { MenuEntry } from './useContextMenu';
import { useTabs } from './useTabs';

/** The `#` menu's field, as the other menus' (`Find someone…`). */
export const ISSUE_SEARCH = 'Find an issue…';

/** Issues the `#` menu offers before anything is typed. */
const LIST_MAX = 30;
/** Stored issues a search reads, before keeping those whose row matches. */
const FIND_MAX = 50;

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

/**
 * The issues a `#` in an Assistant box offers: the recently open ones
 * first, then My work's still open; typing searches every stored issue
 * (`find`). Each is a menu row with its type icon and key.
 */
export function useIssueCandidates() {
  const { view: tabs } = useTabs();
  const assigned = useIssueList('assigned').data;
  const issues = useMemo(() => {
    const seen = new Set<string>();
    const list: Issue[] = [];
    const add = (issue: Issue | undefined) => {
      if (!issue || seen.has(issue.key) || list.length >= LIST_MAX) return;
      seen.add(issue.key);
      list.push(issue);
    };
    for (const recent of tabs.recent) add(tabs.issues[recent.key]);
    for (const issue of assigned ?? []) {
      if (issue.status.category !== 'done') add(issue);
    }
    return list;
  }, [tabs.recent, tabs.issues, assigned]);

  /** A menu row for an issue; `checked` marks the one chosen. */
  const row = (
    issue: Issue,
    pick: (issue: Issue) => void,
    checked?: boolean,
  ): MenuEntry => issueMenuEntry(issue, () => pick(issue), checked);

  /**
   * Stored issues whose key and summary hold every word typed in the
   * menu's field (the full-text search also matches stems, descriptions
   * and comments, which a row doesn't show).
   */
  const find =
    (pick: (issue: Issue) => void) =>
    async (query: string): Promise<MenuEntry[]> => {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      return (await searchIssuesOnce(query, FIND_MAX))
        .filter((issue) => {
          const shown = `${issue.key} ${issue.summary}`.toLowerCase();
          return words.every((word) => shown.includes(word));
        })
        .slice(0, LIST_MAX)
        .map((issue) => row(issue, pick));
    };

  /** How the `#` menu opens: its field, and `find` behind it. */
  const options = (pick: (issue: Issue) => void) => ({
    search: ISSUE_SEARCH,
    find: find(pick),
  });

  return { issues, row, find, options };
}
