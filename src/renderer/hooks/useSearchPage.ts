import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  recentSearches,
  SEARCH_CHIPS,
  searchCounts,
  withTabFilter,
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
import { runCommand } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { useIssueRowMenu } from './useIssueRowMenu';
import { useNow } from './useNow';
import { usePaletteContext } from './usePaletteContext';
import { useListFilter, useViewFolds } from './useListFilter';
import { usePersistentState } from './usePersistentState';
import { selectSearchRow, useSearchCursor } from './useSearchCursor';
import { useSearchFound, useSearchJira } from './useSearchFound';
import { usePanelToggle } from './usePanelToggle';
import { usePeek } from './usePeek';
import { usePlatform } from './usePlatform';
import { readStore, useStore } from './useStore';
import { useSearchPills } from './useSearchPills';
import { useTabsView } from './useTabs';
import { pillQuery, queryPills } from '../../shared/issue-search';
import type { TabFilter } from '../../shared/quick-open';
import { issueTabs } from '../../shared/tabs';
import type { CommandId } from '../../shared/commands';
import { viewCommandForKeyPress } from '../../shared/keymap';

/** A result row's keys for the peek: Space opens or closes it, Esc closes it. */
const PEEK_KEYS: readonly CommandId[] = ['issues.peek', 'list.clearSelection'];

/**
 * The Search page (docs/ui-structure.md › Search): its query (the page id's,
 * then what's typed; ↵ makes it the page's, so back and Recently viewed
 * find it), the chip shown, what every kind found as sections of one list,
 * the row selected (the preview panel's), and its keys and menus.
 */
export function useSearchPage(pageQuery: string) {
  const now = useNow();
  // The page's query is the words typed and the pills' operators
  // (`pillQuery`); read back, the field holds the words, the pills the rest.
  const [opened] = useState(() => queryPills(pageQuery));
  const [typed, setTyped] = useState(opened.text);
  // In tabs and Pinned aren't operators, so no page id holds them: kept
  // per window, as the chip is.
  const [tabFilter, setTabFilter] = usePersistentState<TabFilter>(
    'relay.search.tabs',
    'all',
  );
  const pills = useSearchPills({
    query: typed,
    setQuery: setTyped,
    clearActive: () => undefined,
    place: 'search',
    initial: opened.pills,
    initialFilter: tabFilter,
  });
  // The tabs pill's filter is remembered for the next search.
  const rememberTab = useEffectEvent((filter: TabFilter) => {
    if (filter !== tabFilter) setTabFilter(filter);
  });
  const pillsFilter = pills.filter;
  useEffect(() => rememberTab(pillsFilter), [pillsFilter]);
  const effective = pillQuery(typed, pills.pills).trim();
  // Back, forward or a new search shown: its query (not on mount, where it
  // would take back what was typed before the effect ran).
  const shownQuery = useRef(pageQuery);
  const showQuery = useEffectEvent((query: string) => {
    if (shownQuery.current === query) return;
    shownQuery.current = query;
    const next = queryPills(query);
    setTyped(next.text);
    pills.restore(next.pills, pills.filter);
  });
  useEffect(() => showQuery(pageQuery), [pageQuery]);
  // The kind shown and the folded sections: the view's, kept by main.
  const [chip, setChip] = useListFilter<SearchChip>('search');
  const { folded, setFolded } = useViewFolds('search');
  const searched = useSearchFound(effective);
  const { settled, loading } = searched;
  // In tabs and Pinned: the issues with a tab (pinned), as in ⌘P.
  const view = useTabsView();
  const tabs = useMemo(
    () => new Map(issueTabs(view).map((tab) => [tab.key, tab])),
    [view],
  );
  const found = useMemo(
    () => withTabFilter(searched.found, pills.filter, (key) => tabs.get(key)),
    [searched.found, pills.filter, tabs],
  );
  const { jira, search } = useSearchJira(settled, true);
  // The preview is a peek (Space): the window's right side, beside the list
  // while open (docs/ui-structure.md › Page layouts).
  const [peeking, setPeeking] = usePeek(searchPage(pageQuery));
  const { platform, keymap } = usePlatform();
  const peekToggle = usePanelToggle();

  // Nothing typed: the queries searched last (Recently viewed's).
  const recentPages = useStore('tabs')?.recent;
  const recent = useMemo(
    () => recentSearches(recentPages ?? []),
    [recentPages],
  );
  const nodes = useMemo(
    () => searchNodes({ query: settled, chip, found, jira, recent, now }),
    [settled, chip, found, jira, recent, now],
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
    const page = searchPage(effective);
    if (effective !== pageQuery.trim()) void runCommand('nav.open', { page });
  };
  useEffect(() => {
    if (cursor.focusField > 0) fieldRef.current?.focus();
  }, [cursor.focusField]);
  const askForQuery = useEffectEvent(() => {
    // An empty page asks for a query.
    if (!pageQuery) fieldRef.current?.focus();
  });
  // As the page opens.
  useEffect(() => askForQuery(), []);

  const open = (row: SearchRow, how: 'here' | 'tab') => {
    if (row.kind === 'jira') {
      search();
      return;
    }
    // A recent search: its words and pills here, then its page (which may
    // be the one shown, the field only cleared).
    if (row.kind === 'recent') {
      const next = queryPills(row.query);
      setTyped(next.text);
      pills.restore(next.pills, pills.filter);
      if (row.query !== pageQuery.trim())
        void runCommand('nav.open', { page: searchPage(row.query) });
      return;
    }
    // The query typed becomes the page's (back finds it), except in a
    // pinned tab: that keeps its page, so it would open a tab of its own
    // beside the one the row opens in.
    const place = readStore('app.place');
    const shownTab = readStore('tabs')?.tabs.find((t) => t.id === place?.tab);
    if (!shownTab?.pinned) commit();
    const call = openCall(row, how);
    if (call) void runCommand(call.id, call.params as never);
  };

  const onFieldKey = (event: KeyboardEvent<HTMLInputElement>) => {
    // ⌫ in an empty field takes the last pill off, as in ⌘P.
    if (event.key === 'Backspace' && pills.onKey(event)) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
      listRef.current?.focus();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      listRef.current?.focus();
    }
  };

  // ⌘↵ on a row: a new tab; ↵ and a double-click open it here. Space
  // peeks at the row and closes the peek; Esc closes it.
  const onListKey = (event: KeyboardEvent, row: SearchRow | undefined) => {
    const id = viewCommandForKeyPress(event, platform, PEEK_KEYS, keymap);
    if (id === 'issues.peek' ? row : id && peeking) {
      event.preventDefault();
      setPeeking(id === 'issues.peek' && !peeking);
      return true;
    }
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
    pills: pills.groups,
    pillDomId: pills.domId,
    onPill: pills.toggle,
    loading,
    // What couldn't be read, while nothing was found to show instead.
    failed: Object.values(counts).every((count) => count === 0)
      ? searched.failed
      : null,
    chips,
    chip,
    nodes,
    expanded,
    selection,
    fieldRef,
    listRef,
    onQueryChange: setTyped,
    onFieldKey,
    onChoose: (id: string) => setChip(id as SearchChip),
    onExpandedChange: (next: ReadonlySet<string>) =>
      setFolded(nodes.map((n) => n.key).filter((key) => !next.has(key))),
    onSelectionChange: (next: ReadonlySet<string>) => {
      const key = [...next].at(-1) ?? null;
      selectSearchRow(key, key ? (byKey.get(key) ?? null) : null);
    },
    onActivate,
    onListKey,
    onRowMenu,
    peekToggle,
  };
}

export type SearchPage = ReturnType<typeof useSearchPage>;
export type { SearchNode };
