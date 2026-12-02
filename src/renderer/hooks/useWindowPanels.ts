import { useEffect, useState } from 'react';
import {
  pageLayout,
  panelWidthKind,
  peekListView,
  railKind,
  waitsForSelection,
  type PageView,
  type RailKind,
} from '../../shared/pages';
import type { SidebarMode } from '../layouts/WindowFrameLayout';
import { useCommandHandler } from './useCommands';
import { usePersistentState } from './usePersistentState';
import { useResizableSize } from './useResizableSize';
import { useNarrowerThan } from './useNarrowerThan';
import { usePeek } from './usePeek';
import { usePointerHeld } from './usePointerHeld';
import { useTokenPx } from './useTokenPx';

/**
 * The window's two side regions: whether each shows, their dragged widths
 * and the `view.*` commands that toggle them. `selected`: the page has
 * something selected (a split page that waits for one shows it then).
 */
export function useWindowPanels(page: PageView, selected = false) {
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
  const peekToggles =
    !rail && (peekListView(page) !== null || page.searchQuery !== null);
  const [peeking, setPeeking] = usePeek(page.id);
  const railOpen = rail ? (panelsOpen[rail] ?? true) : false;
  // One that waits for a selection opens once the press that made it ends:
  // a block dragged keeps its grid still until it's dropped. Open, it stays
  // while something is selected.
  const waits = layout === 'split' && waitsForSelection(page);
  const held = usePointerHeld(waits);
  const [shown, setShown] = useState(false);
  const showsSelection = selected && (shown || !held);
  useEffect(() => setShown(showsSelection), [showsSelection]);
  const splitOpen = layout === 'split' && (!waits || showsSelection);
  const inspectorOpen = splitOpen || peeking || railOpen;
  const setRailOpen = (open: boolean) => {
    if (rail) setPanelsOpen((was) => ({ ...was, [rail]: open }));
  };

  // The sidebar: dragged from its right edge, full mode only.
  const sidebarWidth = useResizableSize({
    key: 'relay.sidebarWidth',
    fallback: useTokenPx('--sidebar-w'),
    min: useTokenPx('--sidebar-min-w'),
    max: useTokenPx('--sidebar-max-w'),
    edge: 'right',
  });

  // The right panel: dragged from its left edge, one width per kind.
  const defaults = {
    // An issue's page: room for its details.
    issue: useTokenPx('--inspector-w-wide'),
    detail: useTokenPx('--inspector-w-wide'),
    assistant: useTokenPx('--assistant-context-w'),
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
  // Offered only while the page shown has a rail. Hides what shows (a
  // peek and the rail), else shows the rail.
  useCommandHandler(
    'view.toggleSidePanel',
    () => {
      if (peeking) setPeeking(false);
      setRailOpen(!inspectorOpen);
    },
    rail !== null,
  );
  useCommandHandler('view.showSidePanel', () => setRailOpen(true));
  // That toggle: the peek, on the row under the cursor.
  useCommandHandler('view.togglePeek', () => setPeeking(!peeking), peekToggles);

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
    inspectorToggles: rail
      ? ('rail' as const)
      : peekToggles
        ? ('peek' as const)
        : null,
    /** A peek is open: it covers the rail. */
    peeking,
    inspectorWidth,
  };
}
