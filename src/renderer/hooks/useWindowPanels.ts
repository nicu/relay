import {
  panelVariant,
  panelWidthKind,
  type PageView,
} from '../../shared/pages';
import type { SidebarMode } from '../layouts/WindowFrameLayout';
import { useCommandHandler } from './useCommands';
import { usePersistentState } from './usePersistentState';
import { useResizableSize } from './useResizableSize';
import { useNarrowerThan } from './useNarrowerThan';
import { useTokenPx } from './useTokenPx';

/**
 * The window's two side regions: whether each shows, their dragged widths
 * and the `view.*` commands that toggle them.
 */
export function useWindowPanels(page: PageView) {
  const [sidebarMode, setSidebarMode] = usePersistentState<SidebarMode>(
    'relay.sidebar',
    'full',
  );
  const [inspectorOpen, setInspectorOpen] = usePersistentState(
    'relay.inspector',
    true,
  );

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
    // An issue's page: room for its details and the chat docked under them.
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
  useCommandHandler('view.toggleSidebar', () =>
    setSidebarMode((mode) => (mode === 'full' ? 'rail' : 'full')),
  );
  useCommandHandler('view.toggleInspector', () =>
    setInspectorOpen((open) => !open),
  );
  useCommandHandler('view.showInspector', () => setInspectorOpen(true));

  // A narrow window gives the page the room: the sidebar as its rail.
  const narrow = useNarrowerThan(useTokenPx('--window-narrow-w'));
  return {
    sidebarMode: narrow ? ('rail' as const) : sidebarMode,
    sidebarWidth,
    inspectorOpen,
    inspectorVariant: panelVariant(page),
    inspectorWidth,
    showInspector: () => setInspectorOpen(true),
  };
}
