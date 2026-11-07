import { useCallback } from 'react';
import { readIssueDetails } from '../data/useIssueDetails';
import { DEFAULT_PREFERENCES, type Preferences } from '../../shared/settings';
import { EMPTY_TABS, type TabsView } from '../../shared/tabs';
import { runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useIssueFieldMenus } from './useIssueFieldMenus';
import { issueMenu, useIssueEntries } from './useIssueLinks';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

/** "Open all" never floods the browser. */
const MAX_LINKS = 12;

type At = { x: number; y: number } | undefined;

/** Opens the web links of these issues in the browser (a tab group's "Open all"). */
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

/**
 * The issue tabs (store `issues.tabs`) and the menus of a tab and a group,
 * the same in the title bar and the sidebar.
 */
export function useTabs() {
  const view = (useStore('issues.tabs') as TabsView | undefined) ?? {
    ...EMPTY_TABS,
    issues: {},
  };
  const prefs =
    (useStore('app.preferences') as Preferences | undefined) ??
    DEFAULT_PREFERENCES;
  const openMenu = useContextMenu();
  const { acceleratorFor } = usePlatform();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();

  const tabEntries = useCallback(
    (key: string): MenuEntry[] => {
      const tab = view.tabs.find((t) => t.key === key);
      const groups = view.groups.filter((g) => g.id !== tab?.groupId);
      const issue = entriesFor(key, { localKeys: false });
      // The issue's menu, its tab's own entries after it.
      return issueMenu(key, issue, {
        fields: fieldEntries(key),
        actions: [
          {
            label: tab?.pinned ? 'Unpin' : 'Pin',
            accelerator: acceleratorFor('tabs.togglePin'),
            run: () =>
              void runCommand('tabs.setPinned', { key, pinned: !tab?.pinned }),
          },
          {
            label: 'Add to new group',
            accelerator: acceleratorFor('tabs.group'),
            run: () => void runCommand('tabs.group', { keys: [key] }),
          },
          ...groups.map((group): MenuEntry => ({
            label: `Add to “${group.name}”`,
            run: () =>
              void runCommand('tabs.group', {
                keys: [key],
                groupId: group.id,
              }),
          })),
          ...(tab?.groupId
            ? [
                {
                  label: 'Remove from group',
                  accelerator: acceleratorFor('tabs.ungroup'),
                  run: () => void runCommand('tabs.ungroup', { keys: [key] }),
                },
              ]
            : []),
        ],
        trailing: [
          {
            label: 'Close',
            accelerator: acceleratorFor('tabs.closeActive'),
            run: () => void runCommand('tabs.close', { keys: [key] }),
          },
          {
            label: 'Close other tabs',
            accelerator: acceleratorFor('tabs.closeOthers'),
            enabled: view.tabs.some((t) => !t.pinned && t.key !== key),
            run: () => void runCommand('tabs.closeOthers', { key }),
          },
          {
            label: 'Close all tabs',
            accelerator: acceleratorFor('tabs.closeAll'),
            enabled: view.tabs.some((t) => !t.pinned),
            run: () => void runCommand('tabs.closeAll', undefined),
          },
        ],
      });
    },
    [view, acceleratorFor, entriesFor, fieldEntries],
  );

  const tabMenu = useCallback(
    (key: string, at: At) => openMenu(tabEntries(key), at),
    [openMenu, tabEntries],
  );

  const groupMenu = useCallback(
    // `folds`: the sidebar's Collapse All and Expand All, after the fold.
    (id: string, at: At, folds: MenuEntry[] = []) => {
      const group = view.groups.find((g) => g.id === id);
      if (!group) return Promise.resolve();
      const keys = view.tabs.filter((t) => t.groupId === id).map((t) => t.key);
      const entries: MenuEntry[] = [
        { header: group.name },
        {
          label: 'Rename and colour…',
          accelerator: acceleratorFor('tabs.editGroup'),
          run: () => void runCommand('tabs.editGroup', { id }),
        },
        {
          label: 'New tab in group…',
          accelerator: acceleratorFor('tabs.newInGroup'),
          run: () => void runCommand('tabs.newInGroup', { id }),
        },
        {
          label: group.collapsed ? 'Expand group' : 'Collapse group',
          accelerator: acceleratorFor('tabs.toggleGroup'),
          run: () => void runCommand('tabs.toggleGroup', { id }),
        },
        ...folds,
        {
          label: 'Open all links in browser',
          accelerator: acceleratorFor('tabs.openGroupLinks'),
          run: () => void openIssueLinks(keys),
        },
        { separator: true },
        { header: 'Group tabs by' },
        ...(
          [
            ['Epic', 'epic', 'tabs.groupByEpic'],
            ['Status', 'status', 'tabs.groupByStatus'],
            ['None', 'none', 'tabs.groupByNone'],
          ] as const
        ).map(([label, by, command]) => ({
          label,
          checked: prefs.tabsGroupBy === by,
          accelerator: acceleratorFor(command),
          run: () => void runCommand(command, undefined),
        })),
        { separator: true },
        {
          label: 'Ungroup',
          accelerator: acceleratorFor('tabs.dissolveGroup'),
          run: () => void runCommand('tabs.dissolveGroup', { id }),
        },
        {
          label: 'Close group',
          accelerator: acceleratorFor('tabs.closeGroup'),
          run: () => void runCommand('tabs.closeGroup', { id }),
        },
      ];
      return openMenu(entries, at);
    },
    [view, prefs.tabsGroupBy, openMenu, acceleratorFor],
  );

  return {
    view,
    tabEntries,
    tabMenu,
    groupMenu,
  };
}
