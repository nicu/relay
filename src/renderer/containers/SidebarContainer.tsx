import { useMemo } from 'react';
import { isPageKeyPress } from '../../shared/keymap';
import { forwardToPage } from '../hooks/forwardToPage';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useSidebarFolds } from '../hooks/useSidebarFolds';
import { useSidebarRowMenu } from '../hooks/useSidebarRowMenu';
import { useTabs } from '../hooks/useTabs';
import { useTokenPx } from '../hooks/useTokenPx';
import { SidebarLayout } from '../layouts/SidebarLayout';
import {
  NavListPresenter,
  type NavListItem,
} from '../presenters/NavListPresenter';
import {
  SidebarRowPresenter,
  type ProjectNavItem,
  type SidebarRow,
} from '../presenters/SidebarRowPresenter';
import { issueRowBase } from '../view-models/issueRow';
import {
  arrowsFold,
  isPageRow,
  markedRows,
  sidebarRowKey,
  sidebarRowView,
  sidebarTree,
  tabOfRow,
  tabRowKey,
  withFoldToggles,
} from '../view-models/sidebar';
import { VirtualTreeContainer } from './VirtualTreeContainer';

interface SidebarContainerProps {
  /** Pages, with their counts. */
  navItems: NavListItem[];
  /** The Epics section's projects, each with its epics. */
  projects: ProjectNavItem[];
  showEpics: boolean;
  activeId: string;
  /** The tab this window shows: its pinned row is the selected one. */
  activeTab: string | null;
  /**
   * What the page has selected (an issue, an epic) or shows: its other rows
   * here are marked (an issue's tab, an epic's row).
   */
  selectedItems?: readonly (string | null | undefined)[];
  /** The collapsed rail: icons only. */
  compact: boolean;
  onNavigate: (page: string) => void;
  /** A pinned row: shows its tab. */
  onShowTab: (id: string) => void;
}

/**
 * The sidebar as one virtual tree (docs/ui-structure.md › Sidebar and tabs):
 * the pages, then Pinned (the pinned tabs), then Epics, under their projects
 * when there are several. Sections and projects fold. A page's row shows its
 * page in the window's tab; a pinned row shows its tab.
 */
export function SidebarContainer({
  navItems,
  projects,
  showEpics,
  activeId,
  activeTab,
  selectedItems = [],
  compact,
  onNavigate,
  onShowTab,
}: SidebarContainerProps) {
  const { view } = useTabs();
  const { platform, keymap, shortcutFor } = usePlatform();
  const rowHeight = useTokenPx('--row-h');
  const headingHeight = useTokenPx('--side-heading-h');
  const railHeadingHeight = useTokenPx('--side-heading-h-rail');
  const rowMenu = useSidebarRowMenu(projects);

  const tree = useMemo(
    () =>
      sidebarTree({
        navItems,
        tabs: view,
        projects,
        showEpics,
      }),
    [navItems, view, showEpics, projects],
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
  // The page shown, and its tab's pinned row.
  const selection = useMemo(
    () => new Set([activeId, ...(activeTab ? [tabRowKey(activeTab)] : [])]),
    [activeId, activeTab],
  );
  const marked = useMemo(
    () => markedRows(selectedItems, view),
    // Its items, not the array they come in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedItems.join(' '), view.tabs],
  );
  const pick = (key: string) => {
    const tab = tabOfRow(key);
    if (tab) onShowTab(tab);
    else onNavigate(key);
  };
  const closeLabel = `Close  ${shortcutFor('tabs.closeActive') ?? ''}`.trim();
  const headingSize = compact ? railHeadingHeight : headingHeight;

  return (
    <SidebarLayout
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
          renderItem={(row, state) => {
            const issue =
              row.kind === 'issue' && view.issues[row.key]
                ? issueRowBase(view.issues[row.key])
                : undefined;
            return (
              <SidebarRowPresenter
                row={row}
                view={sidebarRowView(row, {
                  expanded: state.expanded,
                  issue,
                  closeLabel,
                })}
                selected={state.selected}
                marked={marked.has(sidebarRowKey(row))}
                focused={state.focused}
                compact={compact}
                issue={issue}
                onCloseTab={(id) =>
                  void runCommand('tabs.close', { ids: [id] })
                }
              />
            );
          }}
        />
      }
      footer={
        <NavListPresenter
          items={[
            {
              id: 'settings',
              label: 'Settings',
              icon: 'cog',
              shortcut: shortcutFor('settings.open'),
            },
          ]}
          activeId=""
          compact={compact}
          onSelect={() => void runCommand('settings.open', undefined)}
        />
      }
    />
  );
}
