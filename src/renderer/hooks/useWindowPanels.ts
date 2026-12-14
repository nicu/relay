import {
  pageLayout,
  panelWidthKind,
  peekListView,
  railKind,
  type PageView,
  type RailKind,
} from '../../shared/pages';
import type { SidebarMode } from '../layouts/WindowFrameLayout';
import { useCommandHandler } from './useCommands';
import { usePersistentState } from './usePersistentState';
import { useResizableSize } from './useResizableSize';
import { useNarrowerThan } from './useNarrowerThan';
import { usePeek } from './usePeek';
import { useTokenPx } from './useTokenPx';

/**
 * The window's two side regions: whether each shows, their dragged widths
 * and the `view.*` commands that toggle them. `empty`: a split page's list
 * has nothing in it, so nothing beside it. `viewLayout`: the page's view's
 * layout (`peekListView`).
 */
export function useWindowPanels(
  page: PageView,
  empty = false,
  viewLayout?: string,
  /** What the title bar's lead column needs (its lights and buttons): the
   *  sidebar is never narrower, so the tabs start where the card does. */
  leadWidth = 0,
) {
  const [sidebarMode, setSidebarMode] = usePersistentState<SidebarMode>(
    'relay.sidebar',
    'full',
  );
  // Closed entirely (no rail): kept apart, so opening restores the mode.
  const [sidebarClosed, setSidebarClosed] = usePersistentState<boolean>(
    'relay.sidebarClosed',
    false,
  );
  // The right side's one rule (docs/ui-structure.md › Page layouts): a peek
  // while one is open, else a split page's item or a page's rail while it is
  // open (kept per kind: an issue's page, an epic's, Releases…), else closed.
  const [panelsOpen, setPanelsOpen] = usePersistentState<
    Partial<Record<RailKind, boolean>>
  >('relay.panels', {});
  const layout = pageLayout(page);
  const rail = railKind(page);
  // Without a rail, a page with a list to peek from (My work, Search): its
  // toolbar toggle is the peek's.
  const peekable =
    peekListView(page, viewLayout) !== null || page.searchQuery !== null;
  const peekToggles = !rail && peekable;
  const [peekOpen, setPeeking] = usePeek(page.id);
  // A peek left open shows again once the page has a list to peek from.
  const peeking = peekOpen && peekable;
  // An issue's page always shows its rail: its details live there alone.
  const railOpen =
    rail === 'issue' ? true : rail ? (panelsOpen[rail] ?? true) : false;
  // A split page's item: shown unless hidden, kept per page (Triage, Inbox…).
  const split = layout === 'split';
  const [splitsShown, setSplitsShown] = usePersistentState<
    Partial<Record<string, boolean>>
  >('relay.splitPanels', {});
  const splitShown = split && (splitsShown[page.id] ?? true);
  const splitOpen = splitShown && !empty;
  const inspectorOpen = splitOpen || peeking || railOpen;
  const setRailOpen = (open: boolean) => {
    if (rail) setPanelsOpen((was) => ({ ...was, [rail]: open }));
    else if (split) setSplitsShown((was) => ({ ...was, [page.id]: open }));
  };

  // The sidebar: dragged from its right edge, full mode only.
  const sidebarWidth = useResizableSize({
    key: 'relay.sidebarWidth',
    fallback: useTokenPx('--sidebar-w'),
    min: Math.max(useTokenPx('--sidebar-min-w'), leadWidth),
    max: useTokenPx('--sidebar-max-w'),
    edge: 'right',
  });

  // The right panel: dragged from its left edge, one width per kind.
  const defaults = {
    // An issue's page: room for its details.
    issue: useTokenPx('--inspector-w-wide'),
    detail: useTokenPx('--inspector-w-wide'),
  };
  const widthKind = panelWidthKind(page);
  const inspectorWidth = useResizableSize({
    key: `relay.inspectorWidth.${widthKind}`,
    fallback: defaults[widthKind],
    min: useTokenPx('--inspector-min-w'),
    max: useTokenPx('--inspector-max-w'),
    edge: 'left',
  });

  // This window's handlers. Buttons, shortcuts and menu items run them by id.
  // Closed, the toggle opens it as it was; else it folds to the rail and back.
  useCommandHandler('view.toggleSidebar', () => {
    if (sidebarClosed) setSidebarClosed(false);
    else setSidebarMode((mode) => (mode === 'full' ? 'rail' : 'full'));
  });
  useCommandHandler('view.toggleSidebarClosed', () =>
    setSidebarClosed((closed) => !closed),
  );
  // Offered only while the page shown has a rail or is split. Hides what
  // shows (a peek and the rail, a split page's item), else shows it.
  useCommandHandler(
    'view.toggleSidePanel',
    () => {
      if (peeking) setPeeking(false);
      setRailOpen(split ? !splitShown : !inspectorOpen);
    },
    (rail !== null && rail !== 'issue') || split,
  );
  useCommandHandler('view.showSidePanel', () => setRailOpen(true));
  // That toggle: the peek, on the row under the cursor.
  useCommandHandler('view.togglePeek', () => setPeeking(!peeking), peekToggles);

  // What the toolbar's toggle opens: none on an issue's page (its rail
  // always shows).
  let toggles: 'rail' | 'peek' | null = null;
  if (rail !== 'issue' && (rail || split)) toggles = 'rail';
  else if (peekToggles) toggles = 'peek';

  // A narrow window gives the page the room: the sidebar as its rail.
  const narrow = useNarrowerThan(useTokenPx('--window-narrow-w'));
  return {
    sidebarMode: sidebarClosed
      ? ('hidden' as const)
      : narrow
        ? ('rail' as const)
        : sidebarMode,
    sidebarWidth,
    inspectorOpen,
    /**
     * What the page's toolbar toggle opens: its rail, else the peek of a
     * page that has one, else nothing (a split page's item always shows).
     */
    inspectorToggles: toggles,
    /**
     * What the rail toggle reads as: a split page's choice (pressed while
     * kept shown, even with nothing in its list), else whether it shows.
     */
    railShown: split ? splitShown : inspectorOpen,
    /** A peek is open: it covers the rail. */
    peeking,
    inspectorWidth,
  };
}
