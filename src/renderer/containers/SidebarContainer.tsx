import { useMemo } from 'react';
import { issuePage, type TabsView } from '../../shared/tabs';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { readStore } from '../hooks/useStore';
import { useTabDrag } from '../hooks/useTabDrag';
import { useNavMenu } from '../hooks/useNavMenu';
import { useTabs } from '../hooks/useTabs';
import { useTokenPx } from '../hooks/useTokenPx';
import { SidebarLayout } from '../layouts/SidebarLayout';
import type { EpicNavItem } from '../presenters/EpicNavPresenter';
import {
  NavListPresenter,
  type NavListItem,
} from '../presenters/NavListPresenter';
import {
  SidebarRowPresenter,
  type SidebarRow,
  type SidebarSection,
} from '../presenters/SidebarRowPresenter';
import { VirtualTreeContainer, type TreeNode } from './VirtualTreeContainer';

const sectionKey = (id: SidebarSection) => `section:${id}`;
const groupKey = (id: string) => `group:${id}`;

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
  epics: EpicNavItem[];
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
 * then Epics. Sections and groups fold. Issues drag between them: beside
 * another, into a group or another issue (a new group), onto Pinned or Open.
 */
export function SidebarContainer({
  navItems,
  epics,
  showEpics,
  showCounts,
  activeId,
  compact,
  onNavigate,
}: SidebarContainerProps) {
  const { view, tabMenu, groupMenu } = useTabs();
  const navMenu = useNavMenu();
  const { shortcutFor } = usePlatform();
  const rowHeight = useTokenPx('--row-h');
  const headingHeight = useTokenPx('--side-heading-h');
  const railHeadingHeight = useTokenPx('--side-heading-h-rail');
  const [folded, setFolded] = usePersistentState<SidebarSection[]>(
    'relay.sidebarFolded',
    [],
  );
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
    if (showEpics && epics.length > 0) {
      nodes.push({
        key: sectionKey('epics'),
        item: { kind: 'heading', id: 'epics', label: 'Epics' },
        children: epics.map((epic) => ({
          key: epic.id,
          item: { kind: 'epic', item: epic },
        })),
      });
    }
    return nodes;
  }, [navItems, view, showEpics, epics]);

  const expanded = useMemo(
    () =>
      new Set([
        ...(['pinned', 'open', 'epics'] as SidebarSection[])
          .filter((id) => !folded.includes(id))
          .map(sectionKey),
        ...view.groups.filter((g) => !g.collapsed).map((g) => groupKey(g.id)),
      ]),
    [folded, view.groups],
  );

  const onExpandedChange = (next: ReadonlySet<string>) => {
    setFolded(
      (['pinned', 'open', 'epics'] as SidebarSection[]).filter(
        (id) => !next.has(sectionKey(id)),
      ),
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
          getLabel={(row) =>
            row.kind === 'nav'
              ? row.item.label
              : row.kind === 'epic'
                ? row.item.name
                : row.kind === 'issue'
                  ? (view.issues[row.key]?.summary ?? row.key)
                  : row.kind === 'group'
                    ? row.name
                    : row.label
          }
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
