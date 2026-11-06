import { useMemo } from 'react';
import { isPageKeyPress } from '../../shared/keymap';
import { forwardToPage } from '../hooks/forwardToPage';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { usePluginSlot } from '../hooks/usePluginSlot';
import { useSidebarFolds } from '../hooks/useSidebarFolds';
import { useSidebarRowMenu } from '../hooks/useSidebarRowMenu';
import { useTabDrag } from '../hooks/useTabDrag';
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
} from '../view-models/sidebar';
import { VirtualTreeContainer } from './VirtualTreeContainer';

interface SidebarContainerProps {
  /** Pages, with their counts. */
  navItems: NavListItem[];
  /** The Epics section's projects, each with its epics. */
  projects: ProjectNavItem[];
  showEpics: boolean;
  showCounts: boolean;
  activeId: string;
  /**
   * What the page has selected (an issue, an epic) or shows: its other rows
   * here are marked (an issue's tab, an epic's row).
   */
  selectedItems?: readonly (string | null | undefined)[];
  /** The collapsed rail: icons only. */
  compact: boolean;
  onNavigate: (page: string) => void;
}

/** The status bar's context: it has none. */
const STATUS_BAR = {} as Record<string, never>;

/**
 * The sidebar as one virtual tree (docs/ui-structure.md › Sidebar and issue
 * tabs): the pages, then Pinned and Open issues (open ones in their groups),
 * then Epics, under their projects when there are several. Sections, groups
 * and projects fold. Issues drag between them: beside another, into a group
 * or another issue (a new group), onto Pinned or Open.
 */
export function SidebarContainer({
  navItems,
  projects,
  showEpics,
  showCounts,
  activeId,
  selectedItems = [],
  compact,
  onNavigate,
}: SidebarContainerProps) {
  // The status bar (`statusBar`): plugins' items at the sidebar's foot.
  const statusBar = usePluginSlot('statusBar', STATUS_BAR);
  const { view } = useTabs();
  const { platform, keymap, shortcutFor } = usePlatform();
  const rowHeight = useTokenPx('--row-h');
  const headingHeight = useTokenPx('--side-heading-h');
  const railHeadingHeight = useTokenPx('--side-heading-h-rail');
  const rowMenu = useSidebarRowMenu(projects);
  const { dragFor, hintFor } = useTabDrag({
    tabs: view.tabs,
    disabled: compact,
  });

  const roots = useMemo(
    () =>
      sidebarTree({
        navItems,
        tabs: view,
        projects,
        showEpics,
        onCloseAll: () => void runCommand('tabs.closeAll', undefined),
        onFoldAll: (key, open) =>
          void runCommand(open ? 'sidebar.expandAll' : 'sidebar.collapseAll', {
            key,
          }),
      }),
    [navItems, view, showEpics, projects],
  );
  const folds = useSidebarFolds(view, projects, roots);
  const selection = useMemo(() => new Set([activeId]), [activeId]);
  const marked = useMemo(
    () => markedRows(selectedItems),
    // Its items, not the array they come in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedItems.join(' ')],
  );
  const closeLabel = `Close  ${shortcutFor('tabs.closeActive') ?? ''}`.trim();
  const headingSize = compact ? railHeadingHeight : headingHeight;

  return (
    <SidebarLayout
      tree={
        <VirtualTreeContainer<SidebarRow>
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
            const [id] = next;
            if (id && id !== activeId) onNavigate(id);
          }}
          onActivate={(keys) => keys[0] && onNavigate(keys[0])}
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
                  showCounts,
                  issue,
                  closeLabel,
                })}
                selected={state.selected}
                marked={marked.has(sidebarRowKey(row))}
                focused={state.focused}
                compact={compact}
                issue={issue}
                onCloseTab={(key) =>
                  void runCommand('tabs.close', { keys: [key] })
                }
                onCloseGroup={(id) =>
                  void runCommand('tabs.closeGroup', { id })
                }
                drag={dragFor(row, sidebarRowKey(row))}
                dropHint={hintFor(sidebarRowKey(row))}
              />
            );
          }}
        />
      }
      footer={
        <NavListPresenter
          items={[
            ...statusBar.actions.map((action) => ({
              id: action.command,
              label: action.title,
              icon: action.icon,
            })),
            {
              id: 'settings',
              label: 'Settings',
              icon: 'cog',
              trailing: shortcutFor('settings.open'),
            },
          ]}
          activeId=""
          compact={compact}
          onSelect={(id) => {
            if (id === 'settings') void runCommand('settings.open', undefined);
            else if (
              statusBar.actions.some((a) => a.command === id && !a.disabled)
            )
              statusBar.run(id);
          }}
        />
      }
    />
  );
}
