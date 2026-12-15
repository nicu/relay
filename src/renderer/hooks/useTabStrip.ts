import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import { type StripTabDrag } from '../primitives';
import { dropSide, recentRows, stripTabs } from '../view-models/tabStrip';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import type { Navigation } from './useNavigation';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';
import { useTabs } from './useTabs';
import { iconLead, typeLead } from '../view-models/menuLeads';

/** The drag's data type: a tab's id, only within the strip. */
const TAB_DRAG = 'application/x-relay-tab';

/**
 * The title bar's tabs: what each shows, picking, closing and its menu, a
 * drag to reorder, the shown tab kept in view, and Recently viewed under
 * the clock (`nav.recent`).
 */
export function useTabStrip(navigation: Navigation) {
  const { view, tabMenu } = useTabs();
  const projects = useStore('jira.projectList');
  const { shortcutFor } = usePlatform();
  const activeTab = navigation.activeTab?.id ?? null;
  const tabs = stripTabs(view, activeTab, projects);

  // The shown tab in view, once it shows and as the strip changes.
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = stripRef.current;
    const shown = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    shown?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeTab, view.tabs.length]);
  // A mouse wheel scrolls the strip sideways.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      strip.scrollLeft += event.deltaY;
      event.preventDefault();
    };
    strip.addEventListener('wheel', onWheel, { passive: false });
    return () => strip.removeEventListener('wheel', onWheel);
  }, []);

  // A drag within the strip: where it would land, then `tabs.move`.
  const [dragging, setDragging] = useState<string | null>(null);
  const [hint, setHint] = useState<{
    id: string;
    side: 'before' | 'after';
  } | null>(null);
  const end = useCallback(() => {
    setDragging(null);
    setHint(null);
  }, []);
  const dragFor = useCallback(
    (id: string): StripTabDrag => ({
      dragging: dragging === id,
      hint: hint?.id === id && dragging !== id ? hint.side : undefined,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        event.dataTransfer.setData(TAB_DRAG, id);
        event.dataTransfer.effectAllowed = 'move';
        setDragging(id);
      },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        // The drag's own type, not state: a drop may come before React has
        // drawn the drag's start.
        if (!event.dataTransfer.types.includes(TAB_DRAG) || dragging === id)
          return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        const side = dropSide(
          event.clientX,
          event.currentTarget.getBoundingClientRect(),
        );
        if (hint?.id !== id || hint.side !== side) setHint({ id, side });
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        const moving = event.dataTransfer.getData(TAB_DRAG) || dragging;
        if (moving && moving !== id) {
          // Where the drop happened, not the hint: the hint is state, and a
          // drop right after the last move can read the one before (the
          // pointer crossed the tab's other half on its way).
          const side = dropSide(
            event.clientX,
            event.currentTarget.getBoundingClientRect(),
          );
          const ids = view.tabs.map((t) => t.id);
          const before =
            side === 'before' ? id : (ids[ids.indexOf(id) + 1] ?? null);
          void runCommand('tabs.move', { id: moving, before });
        }
        end();
      },
      onDragEnd: end,
    }),
    [dragging, hint, view.tabs, end],
  );

  // Recently viewed: any page, `kind · title`; picking one shows it here.
  // Its button toggles it, as every menu button does (`useMenuButton`).
  const recent = useMenuButton();
  const showRecent = recent.show;
  const openRecent = useCallback(() => {
    const rows = recentRows(view, projects);
    void showRecent(
      [
        { header: 'Recently viewed' },
        ...rows.map((row) => ({
          label: row.title,
          meta: row.kind === 'View' ? undefined : row.kind,
          metaMono: true,
          lead: row.type
            ? typeLead(row.type.kind, row.type.name)
            : iconLead(row.icon, 'md'),
          run: () => navigation.go(row.page),
        })),
      ],
      { search: 'Find a page…', label: 'Recently viewed' },
    );
  }, [view, projects, showRecent, navigation]);
  useCommandHandler('nav.recent', openRecent);

  return {
    tabs,
    stripRef,
    clockRef: recent.buttonRef,
    recentOpen: recent.open,
    dragFor,
    closeLabel: 'Close tab',
    closeShortcut: shortcutFor('tabs.close'),
    onSelect: navigation.show,
    onClose: (id: string) => void runCommand('tabs.close', { ids: [id] }),
    onMenu: (id: string, at?: { x: number; y: number }) => void tabMenu(id, at),
    onNew: () => void runCommand('tabs.new', undefined),
    onRecent: () => void runCommand('nav.recent', undefined),
  };
}
