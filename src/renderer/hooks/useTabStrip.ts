import {
  createElement,
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import { Icon, IssueTypeIcon, type StripTabDrag } from '../primitives';
import { dropSide, recentRows, stripTabs } from '../view-models/tabStrip';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';
import type { Navigation } from './useNavigation';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';
import { useTabs } from './useTabs';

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
  const openMenu = useContextMenu();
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
        if (!dragging || dragging === id) return;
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
        if (moving && hint && moving !== id) {
          const ids = view.tabs.map((t) => t.id);
          const before =
            hint.side === 'before' ? id : (ids[ids.indexOf(id) + 1] ?? null);
          void runCommand('tabs.move', { id: moving, before });
        }
        end();
      },
      onDragEnd: end,
    }),
    [dragging, hint, view.tabs, end],
  );

  // Recently viewed: any page, `kind · title`; picking one shows it here.
  const clockRef = useRef<HTMLButtonElement>(null);
  const [recentOpen, setRecentOpen] = useState(false);
  const openRecent = useCallback(() => {
    const rows = recentRows(view, projects);
    setRecentOpen(true);
    void openMenu(
      [
        { header: 'Recently viewed' },
        ...rows.map((row) => ({
          label: row.title,
          meta: row.kind === 'View' ? undefined : row.kind,
          metaMono: true,
          lead: row.type
            ? createElement(IssueTypeIcon, {
                kind: row.type.kind,
                label: row.type.name,
              })
            : createElement(Icon, { name: row.icon, size: 'md' }),
          run: () => navigation.go(row.page),
        })),
      ],
      clockRef.current ?? undefined,
      { search: 'Find a page…', label: 'Recently viewed' },
    ).finally(() => setRecentOpen(false));
  }, [view, projects, openMenu, navigation]);
  useCommandHandler('nav.recent', openRecent);

  return {
    tabs,
    stripRef,
    clockRef,
    recentOpen,
    dragFor,
    closeLabel: `Close tab  ${shortcutFor('tabs.closeActive') ?? ''}`.trim(),
    onSelect: navigation.show,
    onClose: (id: string) => void runCommand('tabs.close', { ids: [id] }),
    onMenu: (id: string, at?: { x: number; y: number }) => void tabMenu(id, at),
    onNew: () => void runCommand('tabs.new', undefined),
    onRecent: () => void runCommand('nav.recent', undefined),
  };
}
