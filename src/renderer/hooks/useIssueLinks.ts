import { useCallback } from 'react';
import type { IssueLinkActions } from '../primitives';
import { runCommand } from './useCommands';
import { useContextMenu } from './useContextMenu';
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

/**
 * What every issue key on screen does: click opens its page in a tab, ⌘-click
 * in the browser, and the menu offers both, Peek, and copying the key or link.
 */
export function useIssueLinks({ peek }: IssueLinkOptions = {}) {
  const connection = useStore('jira.connection');
  const openMenu = useContextMenu();
  const site = connection.status === 'connected' ? connection.site.url : '';

  return useCallback(
    (key: string): IssueLinkTarget => {
      const href = `${site}/browse/${encodeURIComponent(key)}`;
      const open = () => void runCommand('issue.open', { key });
      const openExternal = () =>
        void runCommand('issue.openInBrowser', { key });
      return {
        href,
        onOpen: open,
        onOpenExternal: openExternal,
        onMenu: (at) =>
          openMenu(
            [
              { header: key },
              { label: 'Open in tab', accelerator: 'Enter', run: open },
              {
                label: 'Open in browser',
                accelerator: 'CmdOrCtrl+Enter',
                run: openExternal,
              },
              {
                label: 'Peek',
                accelerator: 'Space',
                run: peek
                  ? () => peek(key)
                  : () => void runCommand('issue.peek', { key }),
              },
              { separator: true },
              {
                label: 'Copy key',
                accelerator: 'CmdOrCtrl+C',
                run: () => void runCommand('app.copyText', { text: key }),
              },
              {
                label: 'Copy link',
                accelerator: 'Shift+CmdOrCtrl+C',
                run: () => void runCommand('app.copyText', { text: href }),
              },
            ],
            at,
          ),
      };
    },
    [site, openMenu, peek],
  );
}
