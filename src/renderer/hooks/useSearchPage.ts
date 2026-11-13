import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  SEARCH_CHIPS,
  searchCounts,
  searchPage,
  type SearchChip,
} from '../../shared/search-page';
import {
  openCall,
  rowIssue,
  searchNodes,
  searchRows,
  type SearchNode,
  type SearchRow,
} from '../view-models/searchPage';
import type { VirtualListHandle } from './useVirtualList';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { useIssueRowMenu } from './useIssueRowMenu';
import { useNow } from './useNow';
import { usePaletteContext } from './usePaletteContext';
import { usePersistentState } from './usePersistentState';
import { usePlatform } from './usePlatform';
import { selectSearchRow, useSearchCursor } from './useSearchCursor';
import { useSearchFound, useSearchJira } from './useSearchFound';
import { readAccountItem } from './accountStorage';

const OPERATORS_HINT = 'is:open  project:  from:me  …';

/** Whether the window's right panel shows: read as the window keeps it. */
function initialPanel() {
  try {
    const raw = readAccountItem('relay.inspector');
    return raw === null ? true : (JSON.parse(raw) as boolean);
  } catch {
    return true;
  }
}

/**
 * The window's right panel, shown or not, for the page's toggle: it
 * follows the same commands the window's panel does, so the two agree
 * (each page's own panel state comes with the panel toggles' stream,
 * docs/plans/shell-redesign.md › 2).
 */
function usePreviewShown() {
  const [shown, setShown] = useState(initialPanel);
  useCommandHandler('view.toggleInspector', () => setShown((open) => !open));
  useCommandHandler('view.showInspector', () => setShown(true));
  return shown;
}

/**
 * The Search page (docs/ui-structure.md › Search): its query (the page id's,
 * then what's typed; ↵ makes it the page's, so back and Recently viewed
 * find it), the chip shown, what every kind found as sections of one list,
 * the row selected (the preview panel's), and its keys and menus.
 */
export function useSearchPage(pageQuery: string) {
  const { shortcutFor } = usePlatform();
  const now = useNow();
  const [typed, setTyped] = useState(pageQuery);
  // Back, forward or a new search shown: its query (not on mount, where it
  // would take back what was typed before the effect ran).
  const shownQuery = useRef(pageQuery);
  useEffect(() => {
    if (shownQuery.current === pageQuery) return;
    shownQuery.current = pageQuery;
    setTyped(pageQuery);
  }, [pageQuery]);
  const [chip, setChip] = usePersistentState<SearchChip>(
    'relay.search.chip',
    'all',
  );
  const [folded, setFolded] = usePersistentState<string[]>(
    'relay.search.folded',
    [],
  );
  const { settled, found, loading } = useSearchFound(typed);
  const { jira, search } = useSearchJira(settled, true);
  const previewShown = usePreviewShown();

  const nodes = useMemo(
    () => searchNodes({ query: settled, chip, found, jira, now }),
    [settled, chip, found, jira, now],
  );
  const rows = useMemo(() => searchRows(nodes), [nodes]);
  const counts = searchCounts(found);
  const chips = SEARCH_CHIPS.map((c) => ({
    id: c.id,
    label: c.label,
    count: c.id === 'all' ? undefined : counts[c.id],
  }));

  // The selected row: the preview panel's. Kept by key while the results
  // change; gone, the first result.
  const cursor = useSearchCursor();
  const byKey = useMemo(
    () => new Map(rows.map((node) => [node.key, node.item])),
    [rows],
  );
  // What it found first; never Search Jira, which a selection would run.
  const firstKey = rows.find(
    (node) => node.item.kind === 'issue' || node.item.kind === 'hit',
  )?.key;
  const selectedKey =
    cursor.key && byKey.has(cursor.key) ? cursor.key : (firstKey ?? null);
  const selectedRow = selectedKey ? (byKey.get(selectedKey) ?? null) : null;
  useEffect(() => {
    selectSearchRow(selectedKey, selectedRow);
  }, [selectedKey, selectedRow]);
  const selection = useMemo(
    () => new Set(selectedKey ? [selectedKey] : []),
    [selectedKey],
  );

  // ↵ in the field: the query becomes the page's; the list takes over.
  const fieldRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<VirtualListHandle>(null);
  const commit = () => {
    const page = searchPage(typed);
    if (typed.trim() !== pageQuery.trim())
      void runCommand('nav.open', { page });
  };
  useEffect(() => {
    if (cursor.focusField > 0) fieldRef.current?.focus();
  }, [cursor.focusField]);
  useEffect(() => {
    // An empty page asks for a query.
    if (!pageQuery) fieldRef.current?.focus();
  }, []);

  const open = (row: SearchRow, how: 'here' | 'tab') => {
    if (row.kind === 'jira') {
      search();
      return;
    }
    commit();
    const call = openCall(row, how);
    if (call) void runCommand(call.id, call.params as never);
  };

  const onFieldKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
      listRef.current?.focus();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      listRef.current?.focus();
    }
  };

  // ⌘↵ on a row: a new tab; ↵ and a double-click open it here.
  const onListKey = (event: KeyboardEvent, row: SearchRow | undefined) => {
    if (event.key !== 'Enter' || !row) return false;
    if (!(event.metaKey || event.ctrlKey)) return false;
    event.preventDefault();
    open(row, 'tab');
    return true;
  };
  const onActivate = (keys: string[]) => {
    const row = byKey.get(keys[0]);
    if (row) open(row, 'here');
  };

  // A row's menu: an issue's (or what a comment is on) as every list's;
  // anything else, how to open it.
  const issueMenu = useIssueRowMenu();
  const openMenu = useContextMenu();
  const onRowMenu = (row: SearchRow, at?: { x: number; y: number }) => {
    const key = rowIssue(row);
    if (key) {
      issueMenu(key, at);
      return;
    }
    if (row.kind !== 'hit') return;
    void openMenu(
      [
        { header: row.hit.lead },
        { label: 'Open', run: () => open(row, 'here') },
      ],
      at,
    );
  };

  const issueKey = rowIssue(selectedRow ?? undefined);
  usePaletteContext(
    issueKey
      ? { kinds: ['issue'], count: 1, key: issueKey, issueKeys: [issueKey] }
      : null,
  );

  const expanded = useMemo(
    () =>
      new Set(
        nodes
          .filter((node) => !folded.includes(node.key))
          .map((node) => node.key),
      ),
    [nodes, folded],
  );

  return {
    query: typed,
    settled,
    loading,
    hint: OPERATORS_HINT,
    chips,
    chip,
    nodes,
    expanded,
    selection,
    previewShown,
    previewShortcut: shortcutFor('view.toggleInspector'),
    fieldRef,
    listRef,
    onQueryChange: setTyped,
    onFieldKey,
    onChoose: (id: string) => setChip(id as SearchChip),
    onTogglePreview: () => void runCommand('view.toggleInspector', undefined),
    onOperators: () => void runCommand('settings.open', { section: 'search' }),
    onExpandedChange: (next: ReadonlySet<string>) =>
      setFolded(nodes.map((n) => n.key).filter((key) => !next.has(key))),
    onSelectionChange: (next: ReadonlySet<string>) => {
      const key = [...next].at(-1) ?? null;
      selectSearchRow(key, key ? (byKey.get(key) ?? null) : null);
    },
    onActivate,
    onListKey,
    onRowMenu,
  };
}

export type SearchPage = ReturnType<typeof useSearchPage>;
export type { SearchNode };
