// The ask box's menus, and how Ask reads.

import { AGENT_TARGETS, type AgentTarget } from '../../shared/agents';
import type { MenuEntry } from '../hooks/useContextMenu';

/** Ask, naming the outside app it goes to. */
export const askLabel = (app: string | undefined) =>
  app ? `Ask ${app}` : 'Ask';

/** Ask's ⌄: Relay's Assistant, then the outside apps. */
export function sendToEntries(
  sendTo: AgentTarget | 'assistant',
  choose: (value: AgentTarget | 'assistant') => void,
): MenuEntry[] {
  return [
    { header: 'Ask in' },
    {
      label: 'Relay Assistant',
      checked: sendTo === 'assistant',
      run: () => choose('assistant'),
    },
    { separator: true },
    ...AGENT_TARGETS.map((info) => ({
      label: info.label,
      checked: sendTo === info.target,
      run: () => choose(info.target),
    })),
  ];
}

/** `#`'s menu: the issues to tag. */
export function composerIssueEntries({
  label,
  page = [],
  rows,
}: {
  label: string;
  /** What the page selects or shows, first: This page. */
  page?: MenuEntry[];
  rows: MenuEntry[];
}): MenuEntry[] {
  const shown = new Set(page.map((row) => 'issueKey' in row && row.issueKey));
  const rest = rows.filter(
    (row) => !('issueKey' in row) || !shown.has(row.issueKey),
  );
  return page.length > 0
    ? [{ header: 'This page' }, ...page, { header: label }, ...rest]
    : [{ header: label }, ...rest];
}

/**
 * `/`'s menu: what can go in a question, each its own submenu (Recipes
 * only when the chat has any). Its field finds rows in all of them.
 */
export function composerAddEntries({
  recipes,
  people,
  findPeople,
  issues,
  findIssues,
}: {
  recipes: MenuEntry[];
  people: () => Promise<MenuEntry[]>;
  findPeople: (query: string) => Promise<MenuEntry[]>;
  issues: () => MenuEntry[];
  findIssues: (query: string) => Promise<MenuEntry[]>;
}): MenuEntry[] {
  const nothing = () => {};
  return [
    ...(recipes.length > 0
      ? [{ label: 'Recipes', submenu: () => recipes, run: nothing }]
      : []),
    { label: 'People', submenu: people, find: findPeople, run: nothing },
    { label: 'Issues', submenu: issues, find: findIssues, run: nothing },
  ];
}
