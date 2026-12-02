import { useCallback } from 'react';
import { commandEntry } from '../view-models/commandEntry';
import { readIssueDetails } from '../data/useIssueDetails';
import {
  EMPTY_TABS,
  issueOfPage,
  pageOf,
  type TabsView,
} from '../../shared/tabs';
import { runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useIssueFieldMenus } from './useIssueFieldMenus';
import { issueMenu, useIssueEntries } from './useIssueLinks';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

/** "Open all" never floods the browser. */
const MAX_LINKS = 12;

type At = { x: number; y: number } | undefined;

/** Opens the web links of these issues in the browser. */
export async function openIssueLinks(keys: string[]) {
  const all = await Promise.all(keys.map((key) => readIssueDetails(key)));
  const urls = [
    ...new Set(
      all.flatMap((details) => details?.links.map((l) => l.url) ?? []),
    ),
  ];
  for (const url of urls.slice(0, MAX_LINKS)) {
    void runCommand('app.openExternal', { url });
  }
}

/** The tabs (store `tabs`). */
export function useTabsView(): TabsView {
  return (
    (useStore('tabs') as TabsView | undefined) ?? { ...EMPTY_TABS, issues: {} }
  );
}

/**
 * The tabs (store `tabs`) and a tab's menu, the same in the title bar and
 * the sidebar's Pinned: an issue's tab has the issue's menu, its own entries
 * after it.
 */
export function useTabs() {
  const view = useTabsView();
  const openMenu = useContextMenu();
  const { acceleratorFor } = usePlatform();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();

  const tabEntries = useCallback(
    (id: string): MenuEntry[] => {
      const tab = view.tabs.find((t) => t.id === id);
      if (!tab) return [];
      const own: MenuEntry[] = [
        commandEntry(
          'tabs.togglePin',
          () => void runCommand('tabs.setPinned', { id, pinned: !tab.pinned }),
          {
            label: tab.pinned ? 'Unpin' : 'Pin',
            accelerator: acceleratorFor('tabs.togglePin'),
          },
        ),
      ];
      const closing: MenuEntry[] = [
        commandEntry(
          'tabs.close',
          () => void runCommand('tabs.close', { ids: [id] }),
          {
            accelerator: acceleratorFor('tabs.close'),
            // The window's only tab stays.
            enabled: view.tabs.length > 1,
          },
        ),
        commandEntry(
          'tabs.closeOthers',
          () => void runCommand('tabs.closeOthers', { id }),
          {
            accelerator: acceleratorFor('tabs.closeOthers'),
            enabled: view.tabs.some((t) => !t.pinned && t.id !== id),
          },
        ),
        commandEntry(
          'tabs.closeAll',
          () => void runCommand('tabs.closeAll', undefined),
          {
            accelerator: acceleratorFor('tabs.closeAll'),
            enabled: view.tabs.length > 1 && view.tabs.some((t) => !t.pinned),
          },
        ),
      ];
      const key = issueOfPage(pageOf(tab));
      if (!key) return [...own, { separator: true }, ...closing];
      return issueMenu(key, entriesFor(key, { localKeys: false }), {
        fields: fieldEntries(key),
        actions: own,
        trailing: closing,
      });
    },
    [view, acceleratorFor, entriesFor, fieldEntries],
  );

  const tabMenu = useCallback(
    (id: string, at: At) => openMenu(tabEntries(id), at),
    [openMenu, tabEntries],
  );

  return { view, tabEntries, tabMenu };
}
