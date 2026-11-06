import { useMemo, useState, type KeyboardEvent } from 'react';
import { LIST_KEYS, viewCommandForKeyPress } from '../../shared/keymap';
import type { PluginViewRow } from '../../shared/plugins/views';
import { searchPluginView } from '../../shared/plugins/views';
import type { PluginViewAction } from '../../shared/plugins/views';
import { usePluginView } from '../data/usePluginView';
import {
  actionCall,
  actionForKey,
  actionHints,
  pluginViewCursor,
  pluginViewRows,
  pluginViewTree,
} from '../view-models/pluginView';
import { openIssues } from './openIssues';
import { runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useIssueListKeys } from './useIssueListKeys';
import { useIssueSelection } from './useIssueSelection';
import { useListHints } from './useListHints';
import { useNow } from './useNow';
import { usePersistentState } from './usePersistentState';
import { usePlatform } from './usePlatform';
import { usePluginViewFilter } from './usePluginViewFilter';
import { useStore } from './useStore';

/**
 * A plugin's view page (docs/plugins.md › Views), as My work's list: its
 * rows read from the plugin, searched as typed, filtered by its filter;
 * the selection and cursor (the right panel follows it); an issue row's
 * keys and menu are every issue list's (`useIssueListKeys`), with the
 * row's actions added; a plain row's menu is its actions. ↵ opens an
 * issue, or runs a plain row's first action; ⌥ and an action's letter runs
 * it. After an action the view reads again.
 */
export function usePluginViewPage(view: string) {
  const { platform, keymap } = usePlatform();
  /** ⌥ and a letter an issue list's own key has (⌥S, ⌥L): the list's on an issue row. */
  const listHas = (letter: string) =>
    !!viewCommandForKeyPress(
      {
        key: letter,
        code: `Key${letter.toUpperCase()}`,
        altKey: true,
        metaKey: false,
        ctrlKey: false,
        shiftKey: false,
      },
      platform,
      LIST_KEYS,
      keymap,
    );
  const [filter, setFilter] = usePluginViewFilter(view);
  const read = usePluginView(view, filter);
  const [search, setSearch] = useState('');
  const now = useNow();
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    `relay.pluginViews.${view}.collapsed`,
    [],
  );

  const shown = useMemo(
    () => read.data && searchPluginView(read.data, search, read.data.issues),
    [read.data, search],
  );
  const tree = useMemo(
    () => (shown ? pluginViewTree(view, shown, now) : []),
    [view, shown, now],
  );
  const rows = useMemo(() => pluginViewRows(tree), [tree]);
  const total = useMemo(
    () =>
      (read.data?.sections ?? []).reduce(
        (sum, section) => sum + section.rows.length,
        0,
      ),
    [read.data],
  );

  const { selection, onSelectionChange, open } = useIssueSelection(
    pluginViewCursor(view),
  );
  const isIssue = (key: string | null | undefined) =>
    !!key && rows.get(key)?.kind === 'issue';
  // The issue keys act on issue rows only.
  const issueSelection = useMemo(
    () => new Set([...selection].filter((key) => isIssue(key))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selection, rows],
  );
  const listKeys = useIssueListKeys({
    selection: issueSelection,
    onSelectionChange,
    open: isIssue(open) ? open : null,
    // Space: the issue in this view's panel, as an epic's page peeks.
    peek: (key) => {
      onSelectionChange(new Set([key]));
      void runCommand('panel.showIssue', undefined);
    },
  });
  const openMenu = useContextMenu();
  const { hint, hints } = useListHints();

  const run = (row: PluginViewRow, action: PluginViewAction) =>
    void runCommand('plugins.run', actionCall(view, row, action)).then(
      read.refetch,
      // Main has said why in a toast.
      () => {},
    );
  // An issue's menu already has what the plugin adds to every issue's menu.
  const plugins = useStore('plugins.list');
  const inIssueMenu = new Set(
    plugins
      .find((info) => info.manifest.id === view.slice(0, view.lastIndexOf('.')))
      ?.manifest.contributions.filter((c) => c.slot === 'issue.menu')
      .map((c) => c.command),
  );
  const actionEntries = (row: PluginViewRow, issue = false): MenuEntry[] =>
    row.actions
      .filter((action) => !issue || !inIssueMenu.has(action.command))
      .map((action) => ({
        label: action.title,
        ...(action.key
          ? { accelerator: `Alt+${action.key.toUpperCase()}` }
          : {}),
        run: () => run(row, action),
      }));

  const onRowMenu = (key: string, at: { x: number; y: number } | undefined) => {
    const item = rows.get(key);
    if (!item) return;
    if (item.kind === 'issue')
      listKeys.onIssueMenu(key, at, actionEntries(item.row, true));
    else if (item.row.actions.length > 0)
      void openMenu(actionEntries(item.row), at);
  };

  const onKeyDown = (event: KeyboardEvent, focused: string | undefined) => {
    const item = focused ? rows.get(focused) : undefined;
    if (listKeys.onKeyDown(event, isIssue(focused) ? focused : undefined))
      return true;
    const action = item && actionForKey(item.row.actions, event.nativeEvent);
    if (!item || !action) return false;
    event.preventDefault();
    run(item.row, action);
    return true;
  };

  const onActivate = (keys: string[]) => {
    const issues = keys.filter((key) => isIssue(key));
    if (issues.length > 0) {
      openIssues(issues);
      return;
    }
    const item = keys[0] ? rows.get(keys[0]) : undefined;
    const first = item?.row.actions[0];
    if (item && first) run(item.row, first);
  };

  const current = open ? rows.get(open) : undefined;
  const anyIssue = [...rows.values()].some((row) => row.kind === 'issue');
  return {
    read,
    tree,
    total,
    shownCount: rows.size,
    search,
    setSearch,
    filter: read.data?.filter,
    setFilter,
    collapsed,
    setCollapsed,
    selection,
    onSelectionChange,
    onActivate,
    onRowMenu,
    onKeyDown,
    onRegionMouseDown: listKeys.onRegionMouseDown,
    hints: hints(
      [
        ...(anyIssue ? hint('issue.peek', 'Peek') : []),
        ...actionHints(
          (current?.row.actions ?? []).filter(
            (action) =>
              current?.kind !== 'issue' || !action.key || !listHas(action.key),
          ),
          platform === 'macos' ? '⌥' : 'Alt+',
        ),
      ],
      { issues: anyIssue },
    ),
  };
}
