// The ask box's menus, and how Ask reads.

import { AGENT_TARGETS, type AgentTarget } from '../../shared/agents';
import type { MenuEntry } from '../hooks/useContextMenu';

/** Ask, naming the outside app it goes to. */
export const askLabel = (app: string | undefined) =>
  app ? `Ask ${app}` : 'Ask';

/**
 * Ask's ⌄: Relay's Assistant, then the outside apps, each that can't read
 * Relay's data saying so (`cantRead`: `readsRelayNote`'s, by app).
 */
export function sendToEntries(
  sendTo: AgentTarget | 'assistant',
  choose: (value: AgentTarget | 'assistant') => void,
  cantRead: (target: AgentTarget) => string | undefined = () => undefined,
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
      ...(cantRead(info.target) ? { meta: 'Can’t read Relay' } : {}),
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
 * `/`'s menu: what can go in a question, each its own submenu (Skills
 * only when the chat has any). Its field finds rows in all of them.
 */
export function composerAddEntries({
  skills,
  people,
  findPeople,
  issues,
  findIssues,
}: {
  skills: MenuEntry[];
  people: () => Promise<MenuEntry[]>;
  findPeople: (query: string) => Promise<MenuEntry[]>;
  issues: () => MenuEntry[];
  findIssues: (query: string) => Promise<MenuEntry[]>;
}): MenuEntry[] {
  const nothing = () => {};
  return [
    ...(skills.length > 0
      ? [{ label: 'Skills', submenu: () => skills, run: nothing }]
      : []),
    { label: 'People', submenu: people, find: findPeople, run: nothing },
    { label: 'Issues', submenu: issues, find: findIssues, run: nothing },
  ];
}
