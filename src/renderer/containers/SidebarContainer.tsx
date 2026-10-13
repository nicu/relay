import { useMemo, useRef, useState, type DragEvent } from 'react';
import { plural } from '../../shared/format';
import { issuePage, type TabsView } from '../../shared/tabs';
import { statusKind, type EpicTone } from '../../shared/workflow';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { readStore } from '../hooks/useStore';
import { useTabs } from '../hooks/useTabs';
import { useTokenPx } from '../hooks/useTokenPx';
import { SidebarLayout } from '../layouts/SidebarLayout';
import type { EpicNavItem } from '../presenters/EpicNavPresenter';
import {
  NavListPresenter,
  type NavListItem,
} from '../presenters/NavListPresenter';
import { SideRow, type SideRowDrag } from '../primitives';
import { VirtualTreeContainer, type TreeNode } from './VirtualTreeContainer';

type Row =
  | { kind: 'nav'; item: NavListItem }
  | {
      kind: 'heading';
      id: Section;
      label: string;
      count?: number;
      action?: { label: string; onClick: () => void };
    }
  | { kind: 'group'; id: string; name: string; tone: EpicTone; count: number }
  | { kind: 'issue'; key: string; nested: boolean }
  | { kind: 'epic'; item: EpicNavItem };

type Section = 'pinned' | 'open' | 'epics';

const sectionKey = (id: Section) => `section:${id}`;

type Zone = 'before' | 'after' | 'into';
/** A dragged tab, in the drag's data: its own type, so nothing else drops. */
const DRAG_TYPE = 'application/x-jira-assistant-tab';
/** The top and bottom quarter of a row drop beside it; the middle, into it. */
const EDGE = 0.25;
const groupKey = (id: string) => `group:${id}`;

/** A row's key in the tree. */
const keyOf = (row: Row) =>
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
function tabNodes(view: TabsView): TreeNode<Row>[] {
  const nodes: TreeNode<Row>[] = [];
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
  const { shortcutFor } = usePlatform();
  const rowHeight = useTokenPx('--row-h');
  const headingHeight = useTokenPx('--side-heading-h');
  const railHeadingHeight = useTokenPx('--side-heading-h-rail');
  const [folded, setFolded] = usePersistentState<Section[]>(
    'jiraAssistant.sidebarFolded',
    [],
  );
  // After an undo: unfold the sections and groups holding the tabs it
  // brought back, so they're in view.
  useCommandHandler('tabs.reveal', ({ keys }) => {
    // Read now: the undo's change may not have rendered yet.
    const current = readStore('issues.tabs');
    const tabs = current.tabs.filter((t) => keys.includes(t.key));
    const sections: Section[] = tabs.map((t) => (t.pinned ? 'pinned' : 'open'));
    setFolded((current) => current.filter((id) => !sections.includes(id)));
    for (const id of new Set(tabs.map((t) => t.groupId))) {
      const group = current.groups.find((g) => g.id === id);
      if (group?.collapsed) {
        void runCommand('tabs.updateGroup', { id: group.id, collapsed: false });
      }
    }
  });

  // The tab being dragged, and where it would land.
  const dragging = useRef<string | null>(null);
  const [over, setOver] = useState<{ row: string; zone: Zone } | null>(null);

  const roots = useMemo<TreeNode<Row>[]>(() => {
    const nodes: TreeNode<Row>[] = navItems.map((item) => ({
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
        ...(['pinned', 'open', 'epics'] as Section[])
          .filter((id) => !folded.includes(id))
          .map(sectionKey),
        ...view.groups.filter((g) => !g.collapsed).map((g) => groupKey(g.id)),
      ]),
    [folded, view.groups],
  );

  const onExpandedChange = (next: ReadonlySet<string>) => {
    setFolded(
      (['pinned', 'open', 'epics'] as Section[]).filter(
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

  /**
   * Drops the dragged tab: beside an issue (taking its group, or none), into
   * one (its group, or a new group of the two), into a group, onto Pinned
   * (pins it) or onto Open (out of any group).
   */
  const drop = (target: Row, zone: Zone) => {
    const key = dragging.current;
    if (!key) return;
    if (target.kind === 'heading') {
      if (target.id === 'pinned') {
        void runCommand('tabs.move', { key, pinned: true });
      } else if (target.id === 'open') {
        void runCommand('tabs.move', { key, groupId: null });
      }
      return;
    }
    if (target.kind === 'group') {
      void runCommand('tabs.group', { keys: [key], groupId: target.id });
      return;
    }
    if (target.kind !== 'issue' || target.key === key) return;
    const tab = view.tabs.find((t) => t.key === target.key);
    if (!tab) return;
    if (zone === 'into' && !tab.pinned) {
      void runCommand(
        'tabs.group',
        tab.groupId
          ? { keys: [key], groupId: tab.groupId }
          : { keys: [target.key, key] },
      );
      return;
    }
    // After a tab: before the next one beside it, else at the end of its run.
    const index = view.tabs.indexOf(tab);
    const next = view.tabs.slice(index + 1).find((t) => t.key !== key);
    const sameRun =
      next && next.pinned === tab.pinned && next.groupId === tab.groupId;
    void runCommand('tabs.move', {
      key,
      before: zone === 'after' ? (sameRun ? next.key : undefined) : target.key,
      groupId: tab.groupId ?? null,
      pinned: tab.pinned,
    });
  };

  const zoneOf = (row: Row, event: DragEvent<HTMLDivElement>): Zone | null => {
    if (row.kind === 'heading') {
      return row.id === 'epics' ? null : 'into';
    }
    if (row.kind === 'group') return 'into';
    if (row.kind !== 'issue' || row.key === dragging.current) return null;
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientY - box.top) / box.height;
    return at < EDGE ? 'before' : at > 1 - EDGE ? 'after' : 'into';
  };

  const dragFor = (row: Row, rowKey: string): SideRowDrag | undefined => {
    if (compact || row.kind === 'nav' || row.kind === 'epic') return undefined;
    return {
      draggable: row.kind === 'issue',
      onDragStart: (event) => {
        if (row.kind !== 'issue') return;
        dragging.current = row.key;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData(DRAG_TYPE, row.key);
      },
      onDragOver: (event) => {
        if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
        const zone = zoneOf(row, event);
        if (!zone) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (over?.row !== rowKey || over.zone !== zone) {
          setOver({ row: rowKey, zone });
        }
      },
      onDragLeave: (event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
        setOver((current) => (current?.row === rowKey ? null : current));
      },
      onDrop: (event) => {
        event.preventDefault();
        const zone = zoneOf(row, event);
        if (zone) drop(row, zone);
        setOver(null);
        dragging.current = null;
      },
      onDragEnd: () => {
        setOver(null);
        dragging.current = null;
      },
    };
  };
  const hintFor = (rowKey: string) =>
    over?.row === rowKey ? over.zone : undefined;
  const closeLabel = `Close  ${shortcutFor('tabs.closeActive') ?? ''}`.trim();

  return (
    <SidebarLayout
      tree={
        <VirtualTreeContainer<Row>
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
            if (row.kind === 'issue') void tabMenu(row.key, at);
            if (row.kind === 'group') void groupMenu(row.id, at);
          }}
          label="Sidebar"
          renderItem={(row, state) => {
            switch (row.kind) {
              case 'nav':
                return (
                  <SideRow
                    kind="nav"
                    icon={row.item.icon}
                    label={row.item.label}
                    badge={showCounts ? row.item.badge : undefined}
                    trailing={showCounts ? row.item.trailing : undefined}
                    active={state.selected}
                    focused={state.focused}
                    compact={compact}
                  />
                );
              case 'heading':
                return (
                  <SideRow
                    kind="heading"
                    icon={row.id === 'pinned' ? 'star' : undefined}
                    label={row.label}
                    trailing={row.count}
                    action={row.action}
                    expanded={state.expanded}
                    focused={state.focused}
                    compact={compact}
                    drag={dragFor(row, keyOf(row))}
                    dropHint={hintFor(keyOf(row))}
                  />
                );
              case 'group':
                return (
                  <SideRow
                    kind="group"
                    swatch={row.tone}
                    label={row.name}
                    tooltip={`${row.name} · ${plural(row.count, 'tab')}`}
                    trailing={state.expanded ? undefined : String(row.count)}
                    expanded={state.expanded}
                    focused={state.focused}
                    compact={compact}
                    anchor={row.id}
                    drag={dragFor(row, keyOf(row))}
                    dropHint={hintFor(keyOf(row))}
                  />
                );
              case 'issue': {
                const issue = view.issues[row.key];
                return (
                  <SideRow
                    kind="issue"
                    status={issue ? statusKind(issue.status) : undefined}
                    issueKey={row.key}
                    label={issue?.summary ?? row.key}
                    tooltip={
                      issue
                        ? `${row.key} · ${issue.summary} · ${issue.status.name}`
                        : row.key
                    }
                    nested={row.nested}
                    active={state.selected}
                    focused={state.focused}
                    compact={compact}
                    closeLabel={closeLabel}
                    onClose={() =>
                      void runCommand('tabs.close', { keys: [row.key] })
                    }
                    drag={dragFor(row, keyOf(row))}
                    dropHint={hintFor(keyOf(row))}
                  />
                );
              }
              case 'epic':
                return (
                  <SideRow
                    kind="nav"
                    swatch={row.item.tone}
                    label={row.item.name}
                    tooltip={row.item.name}
                    trailing={showCounts ? String(row.item.count) : undefined}
                    active={state.selected}
                    focused={state.focused}
                    compact={compact}
                  />
                );
            }
          }}
        />
      }
      footer={
        <NavListPresenter
          items={[
            {
              id: 'settings',
              label: 'Settings',
              icon: 'gear',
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
