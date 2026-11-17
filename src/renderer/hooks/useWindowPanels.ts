import { useState } from 'react';
import {
  panelKind,
  panelVariant,
  panelWidthKind,
  type PageView,
  type PanelKind,
} from '../../shared/pages';
import type { SidebarMode } from '../layouts/WindowFrameLayout';
import { useCommandHandler } from './useCommands';
import { usePersistentState } from './usePersistentState';
import { useResizableSize } from './useResizableSize';
import { useNarrowerThan } from './useNarrowerThan';
import { useTokenPx } from './useTokenPx';

/**
 * The window's two side regions: whether each shows, their dragged widths
 * and the `view.*` commands that toggle them. `empty`: the right panel would
 * only say nothing is selected; with `autoHide` (preference `panelAutoHide`)
 * it closes then, and opens again on a selection.
 */
export function useWindowPanels(
  page: PageView,
  { autoHide, empty }: { autoHide: boolean; empty: boolean },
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
  // Whether the right panel shows, kept per page kind (My work, an issue's
  // page, the Timesheet…); a page without a kind always shows its panel.
  const [panelsOpen, setPanelsOpen] = usePersistentState<
    Partial<Record<PanelKind, boolean>>
  >('relay.panels', {});
  const kind = panelKind(page);
  const chosenOpen = kind ? (panelsOpen[kind] ?? true) : true;
  const setChosenOpen = (open: (was: boolean) => boolean) => {
    if (!kind) return;
    setPanelsOpen((was) => ({ ...was, [kind]: open(was[kind] ?? true) }));
  };
  // Hidden while empty, the toggle shows it anyway on that page until
  // something is selected; then it follows the user's choice again.
  const [shownEmptyOn, setShownEmptyOn] = useState<string | null>(null);
  if (!empty && shownEmptyOn !== null) setShownEmptyOn(null);
  const shownEmpty = empty && shownEmptyOn === page.id;
  const autoHidden = autoHide && empty && !shownEmpty;
  const inspectorOpen = chosenOpen && !autoHidden;
  const setInspectorOpen = (open: (was: boolean) => boolean) => {
    if (autoHidden) {
      if (open(false)) {
        setShownEmptyOn(page.id);
        setChosenOpen(() => true);
      }
      return;
    }
    if (shownEmpty && !open(true)) {
      setShownEmptyOn(null);
      return;
    }
    setChosenOpen(open);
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
  const panelDefault = useTokenPx('--inspector-w');
  const defaults = {
    // An issue's page: room for its details.
    issue: useTokenPx('--inspector-w-wide'),
    panel: panelDefault,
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
  // Offered only while the page shown has a panel that hides.
  useCommandHandler(
    'view.toggleInspector',
    () => setInspectorOpen((open) => !open),
    kind !== null || autoHidden || shownEmpty,
  );
  useCommandHandler('view.showInspector', () => setInspectorOpen(() => true));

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
    /** The page's panel hides: its toolbar shows the toggle. */
    inspectorToggles: kind !== null || autoHidden || shownEmpty,
    inspectorVariant: panelVariant(page),
    inspectorWidth,
    showInspector: () => setInspectorOpen(() => true),
  };
}
