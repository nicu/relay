import { useCallback } from 'react';
import type { CommandId } from '../../shared/commands';
import { issueUrl } from '../../shared/jira-connection';
import { LIST_KEYS, toAccelerator } from '../../shared/keymap';
import { DEFAULT_PREFERENCES, type Preferences } from '../../shared/settings';
import type { IssueLinkActions } from '../primitives';
import { runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useEffectiveKeymap } from './usePlatform';
import { useIssueFieldMenus } from './useIssueFieldMenus';
import { useStore } from './useStore';

export interface IssueLinkTarget extends IssueLinkActions {
  href: string;
}

export interface IssueLinkOptions {
  /**
   * Peek (Space in the menu): show the issue without leaving the view. Views
   * with a preview panel pass their own; otherwise `issue.peek` shows it in
   * the panel of the list that holds it.
   */
  peek?: (key: string) => void;
}

/** A menu entry that does something (not a header or separator). */
type MenuAction = Extract<MenuEntry, { run: () => void }>;

/** The entries every menu about an issue draws from; callers arrange them. */
export interface IssueEntries {
  openInTab: MenuAction;
  /** "Open comment in browser" for a comment. */
  openInBrowser: MenuAction;
  peek: MenuAction;
  copyKey: MenuAction;
  /** "Copy link to comment" for a comment. */
  copyLink: MenuAction;
}

export interface IssueEntryOptions extends IssueLinkOptions {
  /** Entries about this comment of the issue: its link instead of the issue's. */
  commentId?: string | null;
  /**
   * Show the keys a focused issue row answers to (Enter, and the lists' keys:
   * Space, ⌘↵, ⌘C, …); off for rows that don't handle them.
   */
  localKeys?: boolean;
}

/**
 * Keys a focused issue key or row answers to that the keymap doesn't hold
 * (the lists' own are in it, `LIST_KEYS`).
 */
const LOCAL_KEYS: Partial<Record<CommandId, string>> = {
  'issue.open': 'Enter',
};

/**
 * Builds an issue's menu entries, each running its command. Without a key
 * (a worklog check) they show disabled.
 */
export function useIssueEntries() {
  const keymap = useEffectiveKeymap();
  const prefs =
    (useStore('app.preferences') as Preferences | undefined) ??
    DEFAULT_PREFERENCES;
  return useCallback(
    (
      key: string | null | undefined,
      { commentId, peek, localKeys = true }: IssueEntryOptions = {},
    ): IssueEntries => {
      const accelerator = (id: CommandId) => {
        if (!localKeys && LIST_KEYS.includes(id)) return undefined;
        const binding = keymap[id];
        if (binding) return toAccelerator(binding);
        return localKeys ? LOCAL_KEYS[id] : undefined;
      };
      const comment = commentId ?? undefined;
      const entry = (
        id: CommandId,
        label: string,
        run: (key: string) => void,
      ): MenuAction => ({
        label,
        accelerator: accelerator(id),
        enabled: !!key,
        run: () => key && run(key),
      });
      return {
        // Enter opens a tab, unless it previews ("Open issues in preview").
        openInTab: entry(
          prefs.issuePreview ? 'issue.openInTab' : 'issue.open',
          'Open in tab',
          (key) => void runCommand('issue.openInTab', { key }),
        ),
        openInBrowser: entry(
          'issue.openInBrowser',
          comment ? 'Open comment in browser' : 'Open in browser',
          (key) =>
            void runCommand('issue.openInBrowser', { key, commentId: comment }),
        ),
        peek: entry('issue.peek', 'Peek', (key) =>
          peek ? peek(key) : void runCommand('issue.peek', { key }),
        ),
        copyKey: entry(
          'issue.copyKey',
          key ? `Copy ${key}` : 'Copy key',
          (key) => void runCommand('issue.copyKey', { key }),
        ),
        copyLink: entry(
          'issue.copyLink',
          comment ? 'Copy link to comment' : 'Copy link',
          (key) =>
            void runCommand('issue.copyLink', { key, commentId: comment }),
        ),
      };
    },
    [keymap, prefs.issuePreview],
  );
}

/**
 * An issue key's whole menu: its header, its fields' submenus (Status ▸,
 * Priority ▸, … when given), the ways to open it, then copying.
 */
export function issueMenu(
  key: string,
  entries: IssueEntries,
  { peek = true, fields = [] }: { peek?: boolean; fields?: MenuEntry[] } = {},
): MenuEntry[] {
  return [
    { header: key },
    ...fields,
    ...(fields.length ? [{ separator: true } as const] : []),
    entries.openInTab,
    entries.openInBrowser,
    ...(peek ? [entries.peek] : []),
    { separator: true },
    entries.copyKey,
    entries.copyLink,
  ];
}

/**
 * What every issue key on screen does: click opens its page in a tab, ⌘-click
 * in the browser, and the menu offers both, Peek, and copying the key or link.
 */
export function useIssueLinks({ peek }: IssueLinkOptions = {}) {
  const connection = useStore('jira.connection');
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();
  const site = connection.status === 'connected' ? connection.site.url : '';

  return useCallback(
    (key: string): IssueLinkTarget => ({
      href: issueUrl(site, key),
      onOpen: () => void runCommand('issue.open', { key }),
      onOpenExternal: () => void runCommand('issue.openInBrowser', { key }),
      onMenu: (at) =>
        openMenu(
          issueMenu(key, entriesFor(key, { peek }), {
            fields: fieldEntries(key),
          }),
          at,
        ),
    }),
    // The field menus are built when the menu opens, from fresh mutations.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [site, openMenu, entriesFor, peek],
  );
}
