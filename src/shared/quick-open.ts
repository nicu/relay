// ⌘P's decisions: which issues pass its tab filter, what a typed number or
// key jumps to, and what opening a row runs.

import { isIssueKey } from './issue-key';
import type { PaletteCall } from './palette';
import type { IssueTab } from './tabs';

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
