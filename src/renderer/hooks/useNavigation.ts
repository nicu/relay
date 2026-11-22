import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PAGE_NAMES } from '../../shared/pages';
import type { PlaceHistory } from '../../shared/place';
import {
  EMPTY_TABS,
  neighbourOf,
  pageOf,
  tabShowing,
  type Tab,
  type TabsView,
} from '../../shared/tabs';
import type { NavListItem } from '../presenters/NavListPresenter';
import { runCommand } from './useCommands';
import { readStore, useStore } from './useStore';

// The fixed destinations. Other pages (an epic: `epic:ONE-12`) are reached by
// id; `sidebarPages` picks the ones the sidebar lists, containers add counts.
const NAV_ITEMS: NavListItem[] = [
  'needs-me',
  'my-work',
  'week',
  'activity',
  'assistant',
  'rules',
  'skills',
  'playbooks',
  'triage',
  'releases',
  'errors',
  'captures',
].map((id) => ({
  id,
  label: PAGE_NAMES[id].title,
  icon: PAGE_NAMES[id].icon as NavListItem['icon'],
}));

/** How many tab ids the window remembers visiting, newest first. */
const VISITED_KEPT = 10;

export interface NavigationStart {
  /** The page the window opens on ("Open to", or where it was). */
  page: string;
  /** The tab it showed last time ("Where you left off"). */
  tab?: string | null;
  /** Back and forward kept from before tabs held them, for a first tab. */
  history?: PlaceHistory | null;
  /** The "Open to" page: a new tab's (⌘T), and when no tab is left. */
  home: string;
}

/**
 * The window's tabs and the one it shows (docs/commands.md › Tabs). Each tab
 * keeps its own back / forward history in main (store `tabs`); the window
 * picks which tab shows. `go` browses the shown tab, `openTab` makes a new
 * one, `show` switches. The window starts on its last tab, else a tab
 * showing the page it opens on, else a new one.
 */
export function useNavigation(start: NavigationStart) {
  const view =
    (useStore('tabs') as TabsView | undefined) ??
    ({ ...EMPTY_TABS, issues: {} } as TabsView);
  const [activeTab, setShown] = useState<string | null>(() => {
    const tabs = readStore('tabs')?.tabs ?? [];
    if (start.tab && tabs.some((t) => t.id === start.tab)) return start.tab;
    return tabShowing({ tabs, recent: [] }, start.page)?.id ?? null;
  });
  /**
   * The tab picked to show, at once: a key pressed before React renders the
   * pick (⌘T's tab arriving, then ⌘6) runs the last render's `go`, whose
   * `tab` is still the one left.
   */
  const chosen = useRef(activeTab);
  const setActiveTab = useCallback((id: string | null) => {
    chosen.current = id;
    setShown(id);
  }, []);
  const tab = view.tabs.find((t) => t.id === activeTab);
  // Until the first tab exists, the page it'll show.
  const [pending, setPending] = useState(start.page);
  const activeId = tab ? pageOf(tab) : pending;

  /**
   * A new tab main is still making (⌘T): where the next page goes, so a
   * page picked meanwhile shows in it, not in the tab being left.
   */
  const opening = useRef<Promise<string | undefined> | null>(null);

  /** A new tab on `page`, shown here. */
  const openTab = useCallback(
    async (page: string, options: { quiet?: boolean } = {}) => {
      setPending(page);
      const made = runCommand('tabs.open', { page, ...options }).then(
        (tab) => tab?.id,
      );
      opening.current = made;
      try {
        const id = await made;
        if (id) setActiveTab(id);
        return id;
      } finally {
        if (opening.current === made) opening.current = null;
      }
    },
    [setActiveTab],
  );

  // No tab to show (a fresh start, or every tab closed): one on the page
  // asked for. Once, until it's made.
  const making = useRef(false);
  const first = useRef(true);
  useEffect(() => {
    // A shown tab that just closed is the next effect's: its neighbour shows.
    if (activeTab !== null || making.current) return;
    making.current = true;
    const history = first.current ? start.history : null;
    first.current = false;
    void runCommand('tabs.open', {
      page: pending,
      quiet: true,
      ...(history ? { history } : {}),
    })
      .then((made) => {
        if (made) setActiveTab(made.id);
      })
      // Refused (main between accounts): the next render tries again.
      .catch(() => undefined)
      .finally(() => {
        making.current = false;
      });
  }, [activeTab, pending, start.history, setActiveTab]);

  // The shown tab closed (here, from ⌘K or MCP): the one beside it shows.
  const previous = useRef<Tab[]>(view.tabs);
  useEffect(() => {
    const before = previous.current;
    previous.current = view.tabs;
    if (!activeTab || view.tabs.some((t) => t.id === activeTab)) return;
    // A tab just made isn't in the store yet (main answers before its
    // change arrives): only one the store had can have closed.
    if (!before.some((t) => t.id === activeTab)) return;
    const left = new Set(view.tabs.map((t) => t.id));
    const closing = new Set(
      before.map((t) => t.id).filter((id) => !left.has(id)),
    );
    const next = neighbourOf(before, activeTab, closing);
    if (next) setActiveTab(next);
    else {
      setPending(start.home);
      setActiveTab(null);
    }
  }, [view.tabs, activeTab, start.home, setActiveTab]);

  // The tabs shown lately, newest first (keep-alive keeps the first few).
  const [visited, setVisited] = useState<string[]>([]);
  useEffect(() => {
    if (!tab) return;
    setVisited((was) =>
      was[0] === tab.id
        ? was
        : [tab.id, ...was.filter((id) => id !== tab.id)].slice(0, VISITED_KEPT),
    );
  }, [tab]);
  // A closed tab is forgotten.
  const open = useMemo(() => new Set(view.tabs.map((t) => t.id)), [view.tabs]);
  const recentTabs = useMemo(
    () => visited.filter((id) => open.has(id)),
    [visited, open],
  );

  const go = useCallback(
    (page: string) => {
      // A new tab on its way: the page goes there once it's made.
      if (opening.current) {
        setPending(page);
        void opening.current.then(
          (id) => {
            if (id) void runCommand('tabs.navigate', { id, page });
          },
          // Refused: openTab's caller hears of it; nothing to go to.
          () => undefined,
        );
        return;
      }
      // The tab picked last, though this render may not show it yet.
      const id = chosen.current;
      const tab =
        (readStore('tabs')?.tabs ?? view.tabs).find((t) => t.id === id) ?? null;
      if (!tab) {
        setPending(page);
        // A tab main has made but the store hasn't brought yet: it goes
        // there, so the click isn't lost when the tab arrives.
        if (id) void runCommand('tabs.navigate', { id, page });
        return;
      }
      if (pageOf(tab) === page) return;
      // A pinned tab keeps its page: another shows there, in an unpinned
      // tab already showing it, else a new one.
      if (tab.pinned) {
        const showing = view.tabs.find((t) => !t.pinned && pageOf(t) === page);
        if (showing) setActiveTab(showing.id);
        else void openTab(page, { quiet: true });
        return;
      }
      void runCommand('tabs.navigate', { id: tab.id, page });
    },
    [view.tabs, openTab, setActiveTab],
  );

  const back = useCallback(() => {
    if (tab && tab.index > 0)
      void runCommand('tabs.step', { id: tab.id, by: -1 });
  }, [tab]);

  const forward = useCallback(() => {
    if (tab && tab.index < tab.history.length - 1)
      void runCommand('tabs.step', { id: tab.id, by: 1 });
  }, [tab]);

  /** Shows a tab here; a tab already showing `page` stands for it. */
  // At once: no transition, the app is fast enough to need none.
  const show = useCallback((id: string) => setActiveTab(id), [setActiveTab]);

  /** A new tab on the "Open to" page (⌘T, the strip's +). */
  const newTab = useCallback(
    () => void openTab(start.home),
    [openTab, start.home],
  );

  return {
    items: NAV_ITEMS,
    activeId,
    /** The fixed destination being shown, if it is one. */
    active: NAV_ITEMS.find((item) => item.id === activeId),
    /** The tabs (store `tabs`) and the one shown here. */
    tabs: view,
    activeTab: tab ?? null,
    /** Open tabs shown lately, newest first. */
    recentTabs,
    go,
    back,
    forward,
    show,
    openTab,
    newTab,
    canGoBack: !!tab && tab.index > 0,
    canGoForward: !!tab && tab.index < tab.history.length - 1,
  };
}

export type Navigation = ReturnType<typeof useNavigation>;
