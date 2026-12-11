import { useMemo } from 'react';
import { isPageKeyPress } from '../../shared/keymap';
import { forwardToPage } from '../hooks/forwardToPage';
import { runCommand } from '../hooks/useCommands';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useSidebarCounts } from '../data/useSidebarCounts';
import { usePlatform } from '../hooks/usePlatform';
import { useSidebarFolds } from '../hooks/useSidebarFolds';
import { useNow } from '../hooks/useNow';
import { useSidebarRowMenu } from '../hooks/useSidebarRowMenu';
import { useStore } from '../hooks/useStore';
import { isRunning } from '../../shared/timers';
import { formatClock } from '../../shared/format';
import { useTokenPx } from '../hooks/useTokenPx';
import { SidebarLayout } from '../layouts/SidebarLayout';
import { withPageCounts, type NavListItem } from '../view-models/windowPage';
import { SidebarRowPresenter } from '../presenters/SidebarRowPresenter';
import {
  type ProjectNavItem,
  type SidebarRow,
  arrowsFold,
  isPageRow,
  markedRows,
  sidebarRowKey,
  sidebarRowView,
  sidebarTree,
  timerSection,
  withFoldToggles,
} from '../view-models/sidebar';
import { SidebarHeaderContainer } from './SidebarHeaderContainer';
import { SidebarStatusContainer } from './SidebarStatusContainer';
import { VirtualTreeContainer } from './VirtualTreeContainer';

interface SidebarContainerProps {
  /** Pages, with their counts. */
  navItems: NavListItem[];
  /** The Projects section's projects, each with its epics, pinned first. */
  projects: ProjectNavItem[];
  /** Projects hidden: a folded Hidden row at the section's end. */
  hiddenProjects?: ProjectNavItem[];
  /** Projects pinned (`projects.pin`). */
  pinned?: readonly string[];
  showEpics: boolean;
  activeId: string;
  /**
   * What the page has selected (an issue, an epic) or shows: its rows here
   * are marked (an epic's, a project's).
   */
  selectedItems?: readonly (string | null | undefined)[];
  /** The collapsed rail: icons only. */
  compact: boolean;
  onNavigate: (page: string) => void;
}

/**
 * The sidebar as one virtual tree (docs/ui-structure.md › Sidebar and tabs):
 * the pages, then Epics, under their projects when there are several. The
 * tabs are the title bar's strip. Sections and projects fold. A page's row
 * shows its page in the window's tab.
 */
export function SidebarContainer({
  navItems,
  projects,
  hiddenProjects,
  pinned,
  showEpics,
  activeId,
  selectedItems = [],
  compact,
  onNavigate,
}: SidebarContainerProps) {
  const { platform, keymap } = usePlatform();
  const rowHeight = useTokenPx('--row-h');
  const headingHeight = useTokenPx('--side-heading-h');
  const railHeadingHeight = useTokenPx('--side-heading-h-rail');
  const rowMenu = useSidebarRowMenu(projects, hiddenProjects);
  // Running timers (docs/plans/playbooks.md › Timers): their section ticks
  // with the clock while any runs.
  const timers = useStore('timers');
  const { timeFormat } = useStore('app.preferences');
  const now = useNow(timers.entries.some(isRunning) ? 15_000 : 60_000);
  const timersNode = useMemo(
    () =>
      timerSection(timers, {
        now,
        clock: (at) => formatClock(at, timeFormat),
        actions: {
          endAt: (id, at) => void runCommand('timers.stop', { ids: [id], at }),
          start: (key) =>
            void runCommand('timers.start', { key, from: 'sidebar' }),
          stop: (key) => void runCommand('timers.stop', { key }),
          switchTo: (key) =>
            void runCommand('timers.switch', { key, from: 'sidebar' }),
          hide: (key) => void runCommand('timers.hide', { key }),
          stopAll: () => void runCommand('timers.stopAll', undefined),
        },
      }),
    [timers, now, timeFormat],
  );

  // The Timesheet's count (docs/plans/screen-rework.md › Phase 4): read
  // quietly, never a Jira request of its own.
  const { weekStartsOn } = useCalendarPrefs();
  const { drafts } = useSidebarCounts(now, weekStartsOn);
  const counted = useMemo(
    () => withPageCounts(navItems, { drafts }),
    [navItems, drafts],
  );
  const tree = useMemo(
    () =>
      sidebarTree({
        navItems: counted,
        projects,
        hiddenProjects,
        pinned,
        showEpics,
        timers: timersNode,
      }),
    [counted, showEpics, projects, hiddenProjects, pinned, timersNode],
  );
  const folds = useSidebarFolds(projects, tree);
  // Each section's fold toggle, by what's folded under it.
  const roots = useMemo(
    () =>
      withFoldToggles(
        tree,
        folds.expanded,
        (key, open) =>
          void runCommand(open ? 'sidebar.expandAll' : 'sidebar.collapseAll', {
            key,
          }),
      ),
    [tree, folds.expanded],
  );
  // The page shown (Standup is My work's view: its row).
  const selection = useMemo(
    () => new Set([activeId === 'standup' ? 'my-work' : activeId]),
    [activeId],
  );
  // Its items, not the array they come in.
  const selectedKeys = selectedItems.join(' ');
  const marked = useMemo(
    () => markedRows(selectedKeys.split(' ')),
    [selectedKeys],
  );
  const pick = (key: string) => {
    if (key !== activeId) onNavigate(key);
  };
  const headingSize = compact ? railHeadingHeight : headingHeight;

  return (
    <SidebarLayout
      header={<SidebarHeaderContainer compact={compact} />}
      tree={
        <VirtualTreeContainer<SidebarRow>
          stickyParents={!compact}
          roots={roots}
          expanded={folds.expanded}
          onExpandedChange={folds.onExpandedChange}
          rowSize={(row) => (row.kind === 'heading' ? headingSize : rowHeight)}
          isSelectable={isPageRow}
          onItemMouseDown={folds.onItemMouseDown}
          // No type-to-select: picking a row here changes the page, so a
          // letter typed with the sidebar focused would leave Inbox.
          selection={selection}
          onSelectionChange={(next) => {
            const id = [...next].find((key) => !selection.has(key));
            if (id) pick(id);
          }}
          onActivate={(keys) => keys[0] && pick(keys[0])}
          onItemContextMenu={rowMenu}
          // The shown page keeps its keys (⌥U, ⌥→) with the sidebar focused,
          // but for what the sidebar's own do.
          onKeyDown={(event, row) => {
            if (arrowsFold(event.key, row)) return false;
            if (!isPageKeyPress(event, platform, keymap)) return false;
            return forwardToPage(event.nativeEvent);
          }}
          label="Sidebar"
          renderItem={(row, state) => (
            <SidebarRowPresenter
              row={row}
              view={sidebarRowView(row, { expanded: state.expanded })}
              selected={state.selected}
              marked={marked.has(sidebarRowKey(row))}
              focused={state.focused}
              compact={compact}
            />
          )}
        />
      }
      footer={<SidebarStatusContainer compact={compact} />}
    />
  );
}
