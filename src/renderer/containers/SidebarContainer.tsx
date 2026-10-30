import { useMemo } from 'react';
import { isPageKeyPress } from '../../shared/keymap';
import { issuePage, type TabsView } from '../../shared/tabs';
import { forwardToPage } from '../hooks/forwardToPage';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { readStore } from '../hooks/useStore';
import { useTabDrag } from '../hooks/useTabDrag';
import { useNavMenu } from '../hooks/useNavMenu';
import { useContextMenu } from '../hooks/useContextMenu';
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
  type SidebarSection,
} from '../presenters/SidebarRowPresenter';
import { VirtualTreeContainer, type TreeNode } from './VirtualTreeContainer';

const sectionKey = (id: SidebarSection) => `section:${id}`;
const groupKey = (id: string) => `group:${id}`;
const projectKey = (key: string) => `project:${key}`;

/** A row's key in the tree. */
const keyOf = (row: SidebarRow) =>
  row.kind === 'nav'
    ? row.item.id
    : row.kind === 'heading'
      ? sectionKey(row.id)
      : row.kind === 'group'
        ? groupKey(row.id)
        : row.kind === 'issue'
          ? issuePage(row.key)
          : row.kind === 'project'
            ? projectKey(row.key)
            : row.item.id;

/** The tabs, as sidebar rows: ungrouped ones, and groups holding theirs. */
function tabNodes(view: TabsView): TreeNode<SidebarRow>[] {
  const nodes: TreeNode<SidebarRow>[] = [];
  const seen = new Set<string>();
  for (const tab of view.tabs) {
    if (tab.pinned) continue;
    const group = tab.groupId
      ? view.groups.find((g) => g.id === tab.groupId)
      : undefined;
    if (!group) {
      nodes.push({
        key: issuePage(tab.key),
        item: { kind: 'issue', key: tab.key, nested: false },
      });
      continue;
    }
    if (seen.has(group.id)) continue;
    seen.add(group.id);
    const members = view.tabs.filter((t) => t.groupId === group.id);
    nodes.push({
      key: groupKey(group.id),
      item: {
        kind: 'group',
        id: group.id,
        name: group.name,
        tone: group.color,
        count: members.length,
      },
      children: members.map((t) => ({
        key: issuePage(t.key),
        item: { kind: 'issue', key: t.key, nested: true },
      })),
    });
  }
  return nodes;
}

interface SidebarContainerProps {
  /** Pages, with their counts. */
  navItems: NavListItem[];
  /** The Epics section's projects, each with its epics. */
  projects: ProjectNavItem[];
  showEpics: boolean;
  showCounts: boolean;
  activeId: string;
  /** The collapsed rail: icons only. */
  compact: boolean;
  onNavigate: (page: string) => void;
}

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
  compact,
  onNavigate,
}: SidebarContainerProps) {
  const { view, tabMenu, groupMenu } = useTabs();
  const navMenu = useNavMenu();
  const { platform, keymap, shortcutFor } = usePlatform();
  const rowHeight = useTokenPx('--row-h');
  const headingHeight = useTokenPx('--side-heading-h');
  const railHeadingHeight = useTokenPx('--side-heading-h-rail');
  const [folded, setFolded] = usePersistentState<SidebarSection[]>(
    'relay.sidebarFolded',
    [],
  );
  const [foldedProjects, setFoldedProjects] = usePersistentState<string[]>(
    'relay.sidebarFoldedProjects',
    [],
  );
  const openMenu = useContextMenu();
  // After an undo: unfold the sections and groups holding the tabs it
  // brought back, so they're in view.
  useCommandHandler('tabs.reveal', ({ keys }) => {
    // Read now: the undo's change may not have rendered yet.
    const current = readStore('issues.tabs');
    const tabs = current.tabs.filter((t) => keys.includes(t.key));
    const sections: SidebarSection[] = tabs.map((t) =>
      t.pinned ? 'pinned' : 'open',
    );
    setFolded((current) => current.filter((id) => !sections.includes(id)));
    for (const id of new Set(tabs.map((t) => t.groupId))) {
      const group = current.groups.find((g) => g.id === id);
      if (group?.collapsed) {
        void runCommand('tabs.updateGroup', { id: group.id, collapsed: false });
      }
    }
  });

  const { dragFor, hintFor } = useTabDrag({
    tabs: view.tabs,
    disabled: compact,
  });

  const roots = useMemo<TreeNode<SidebarRow>[]>(() => {
    const nodes: TreeNode<SidebarRow>[] = navItems.map((item) => ({
      key: item.id,
      item: { kind: 'nav', item },
    }));
    const pinned = view.tabs.filter((tab) => tab.pinned);
    if (pinned.length > 0) {
      nodes.push({
        key: sectionKey('pinned'),
        item: { kind: 'heading', id: 'pinned', label: 'Pinned' },
        children: pinned.map((tab) => ({
          key: issuePage(tab.key),
          item: { kind: 'issue', key: tab.key, nested: false },
        })),
      });
    }
    const open = view.tabs.filter((tab) => !tab.pinned);
    if (open.length > 0) {
      nodes.push({
        key: sectionKey('open'),
        item: {
          kind: 'heading',
          id: 'open',
          label: 'Open',
          count: open.length,
          action: {
            label: 'Close all',
            onClick: () => void runCommand('tabs.closeAll', undefined),
          },
        },
        children: tabNodes(view),
      });
    }
    // Each project, followed or holding your issues' epics, with its epics.
    if (showEpics && projects.length > 0) {
      nodes.push({
        key: sectionKey('epics'),
        item: { kind: 'heading', id: 'epics', label: 'Projects' },
        children: projects.map((project) => ({
          key: projectKey(project.key),
          item: {
            kind: 'project',
            key: project.key,
            name: project.name,
            count: project.epics.length,
          },
          children: project.epics.map((epic) => ({
            key: epic.id,
            item: { kind: 'epic' as const, item: epic, nested: true },
          })),
        })),
      });
    }
    return nodes;
  }, [navItems, view, showEpics, projects]);

  const expanded = useMemo(
    () =>
      new Set([
        ...(['pinned', 'open', 'epics'] as SidebarSection[])
          .filter((id) => !folded.includes(id))
          .map(sectionKey),
        ...view.groups.filter((g) => !g.collapsed).map((g) => groupKey(g.id)),
        ...projects
          .filter((p) => !foldedProjects.includes(p.key))
          .map((p) => projectKey(p.key)),
      ]),
    [folded, view.groups, projects, foldedProjects],
  );

  const onExpandedChange = (next: ReadonlySet<string>) => {
    setFolded(
      (['pinned', 'open', 'epics'] as SidebarSection[]).filter(
        (id) => !next.has(sectionKey(id)),
      ),
    );
    setFoldedProjects(
      projects.filter((p) => !next.has(projectKey(p.key))).map((p) => p.key),
    );
    for (const group of view.groups) {
      const collapsed = !next.has(groupKey(group.id));
      if (collapsed !== group.collapsed) {
        void runCommand('tabs.updateGroup', { id: group.id, collapsed });
      }
    }
  };

  const selection = useMemo(() => new Set([activeId]), [activeId]);

  const closeLabel = `Close  ${shortcutFor('tabs.closeActive') ?? ''}`.trim();

  return (
    <SidebarLayout
      tree={
        <VirtualTreeContainer<SidebarRow>
          roots={roots}
          expanded={expanded}
          onExpandedChange={onExpandedChange}
          rowSize={(row) =>
            row.kind === 'heading'
              ? compact
                ? railHeadingHeight
                : headingHeight
              : rowHeight
          }
          isSelectable={(row) => row.kind !== 'heading' && row.kind !== 'group'}
          // A project's row opens its page; its arrow folds its epics.
          onItemMouseDown={(row, event) => {
            if (row.kind !== 'project' || event.button !== 0) return false;
            if (!(event.target as Element).closest('[data-fold]')) return false;
            setFoldedProjects((was) =>
              was.includes(row.key)
                ? was.filter((key) => key !== row.key)
                : [...was, row.key],
            );
            return true;
          }}
          // No type-to-select: picking a row here changes the page, so a
          // letter typed with the sidebar focused would leave Inbox.
          selection={selection}
          onSelectionChange={(next) => {
            const [id] = next;
            if (id && id !== activeId) onNavigate(id);
          }}
          onActivate={(keys) => keys[0] && onNavigate(keys[0])}
          onItemContextMenu={(row, at) => {
            if (row.kind === 'nav')
              void navMenu(row.item.id, row.item.label, at);
            if (row.kind === 'issue') void tabMenu(row.key, at);
            if (row.kind === 'group') void groupMenu(row.id, at);
            if (row.kind === 'project') {
              const project = projects.find((p) => p.key === row.key);
              if (!project) return;
              void openMenu(
                [
                  { header: `${project.name} · ${project.key}` },
                  project.followed
                    ? {
                        label: 'Unfollow',
                        run: () =>
                          void runCommand('projects.unfollow', {
                            key: project.key,
                          }),
                      }
                    : {
                        label: 'Follow',
                        run: () =>
                          void runCommand('projects.follow', {
                            key: project.key,
                          }),
                      },
                ],
                at,
              );
            }
          }}
          // The shown page keeps its keys (⌥U, ⌥→) with the sidebar focused,
          // but for what the sidebar's own do: arrows fold a row with children.
          onKeyDown={(event, row) => {
            const folds =
              (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
              !!row &&
              row.kind !== 'nav' &&
              row.kind !== 'issue' &&
              row.kind !== 'epic';
            if (folds || !isPageKeyPress(event, platform, keymap)) return false;
            return forwardToPage(event.nativeEvent);
          }}
          label="Sidebar"
          renderItem={(row, state) => (
            <SidebarRowPresenter
              row={row}
              selected={state.selected}
              focused={state.focused}
              expanded={state.expanded}
              compact={compact}
              showCounts={showCounts}
              issue={row.kind === 'issue' ? view.issues[row.key] : undefined}
              closeLabel={closeLabel}
              onCloseTab={(key) =>
                void runCommand('tabs.close', { keys: [key] })
              }
              onCloseGroup={(id) => void runCommand('tabs.closeGroup', { id })}
              drag={dragFor(row, keyOf(row))}
              dropHint={hintFor(keyOf(row))}
            />
          )}
        />
      }
      footer={
        <NavListPresenter
          items={[
            {
              id: 'settings',
              label: 'Settings',
              icon: 'cog',
              trailing: shortcutFor('settings.open'),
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
