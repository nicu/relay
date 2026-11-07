// The sidebar as a tree: its rows' keys, the projects with their epics, the
// pages, Pinned, Open and Projects sections, what's folded, and each row's
// words.

import { plural } from '../../shared/format';
import { shownKey } from '../../shared/new-issue';
import { epicPage, PROJECT_PAGE } from '../../shared/pages';
import { projectEpics } from '../../shared/projects';
import { issuePage, type TabsView } from '../../shared/tabs';
import { expandedAfter, groupKey, type TreeNode } from '../../shared/tree';
import { epicView } from '../../shared/workflow';
import type { EpicNavItem } from '../presenters/EpicNavPresenter';
import type { NavListItem } from '../presenters/NavListPresenter';
import type {
  ProjectNavItem,
  SidebarRow,
  SidebarSection,
} from '../presenters/SidebarRowPresenter';
import type { SideRowAction } from '../primitives';
import type { IssueRowBase } from './issueRow';

const SECTIONS: SidebarSection[] = ['pinned', 'open', 'epics'];

const sectionKey = (id: SidebarSection) => `section:${id}`;
const projectKey = (key: string) => `project:${key}`;

/** A row's key in the tree. */
/**
 * The rows that stand for what the page has selected or shows (an issue's
 * tab, an epic's row, a project's), so the sidebar marks them: an issue or
 * epic by its key, a project by its page.
 */
export function markedRows(items: readonly (string | null | undefined)[]) {
  const rows = new Set<string>();
  for (const item of items) {
    if (!item) continue;
    if (item.startsWith(PROJECT_PAGE))
      rows.add(projectKey(item.slice(PROJECT_PAGE.length)));
    else {
      rows.add(issuePage(item));
      rows.add(epicPage(item));
    }
  }
  return rows;
}

export const sidebarRowKey = (row: SidebarRow) => {
  switch (row.kind) {
    case 'nav':
    case 'epic':
      return row.item.id;
    case 'heading':
      return sectionKey(row.id);
    case 'group':
      return groupKey(row.id);
    case 'issue':
      return issuePage(row.key);
    case 'project':
      return projectKey(row.key);
  }
};

/** The sidebar's Projects (`projectEpics`), each epic as a row. */
export function projectNavItems(
  facts: Parameters<typeof projectEpics>[0],
): ProjectNavItem[] {
  return projectEpics(facts).map((project) => ({
    ...project,
    epics: project.epics.map(({ epic, mine }): EpicNavItem => ({
      id: epicPage(epic.key),
      ...epicView(epic),
      count: mine,
    })),
  }));
}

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

/**
 * Whether Collapse All and Expand All would change anything under a row: a
 * section's rows that fold, or a row's own children.
 */
export const foldsAll = (node: TreeNode<SidebarRow>) =>
  node.item.kind === 'heading'
    ? !!node.children?.some((child) => (child.children?.length ?? 0) > 0)
    : (node.children?.length ?? 0) > 0;

/** Expand All, or Collapse All, on the row `key`. */
const foldToggle = (
  key: string,
  open: boolean,
  onFoldAll: (key: string, open: boolean) => void,
): SideRowAction =>
  open
    ? {
        id: 'expand-all',
        label: 'Expand All',
        icon: 'expand-all',
        onClick: () => onFoldAll(key, true),
      }
    : {
        id: 'collapse-all',
        label: 'Collapse All',
        icon: 'collapse-all',
        onClick: () => onFoldAll(key, false),
      };

/**
 * One fold toggle, shown on hover, first among the row's actions: on a
 * section heading that `foldsAll`, Expand All when every row under it that
 * folds is folded, else Collapse All; on a project with epics, its own fold.
 */
export function withFoldToggles(
  nodes: readonly TreeNode<SidebarRow>[],
  expanded: ReadonlySet<string>,
  onFoldAll: (key: string, open: boolean) => void,
): TreeNode<SidebarRow>[] {
  return nodes.map((node) => {
    const { item } = node;
    if (item.kind === 'project' && foldsAll(node)) {
      const toggle = foldToggle(node.key, !expanded.has(node.key), onFoldAll);
      return {
        ...node,
        item: { ...item, actions: [toggle, ...(item.actions ?? [])] },
      };
    }
    if (item.kind !== 'heading' || !foldsAll(node)) return node;
    const allFolded = !(node.children ?? []).some(
      (child) => (child.children?.length ?? 0) > 0 && expanded.has(child.key),
    );
    return {
      ...node,
      item: {
        ...item,
        actions: [
          foldToggle(node.key, allFolded, onFoldAll),
          ...(item.actions ?? []),
        ],
      },
      children:
        node.children && withFoldToggles(node.children, expanded, onFoldAll),
    };
  });
}

function findNode<T>(
  nodes: readonly TreeNode<T>[],
  key: string,
): TreeNode<T> | undefined {
  for (const node of nodes) {
    if (node.key === key) return node;
    const found = node.children && findNode(node.children, key);
    if (found) return found;
  }
  return undefined;
}

/**
 * The tree's unfolded rows after Collapse All (`open` false) or Expand All
 * on the row `key`, else on every section: the row and all below it. A
 * section open stays open, its rows folding, as VS Code's views do.
 */
export function foldAllUnder(
  roots: readonly TreeNode<SidebarRow>[],
  expanded: ReadonlySet<string>,
  open: boolean,
  key?: string,
) {
  const targets = key
    ? [findNode(roots, key)].filter((node) => node !== undefined)
    : roots.filter((node) => node.item.kind === 'heading');
  let next: Set<string> = new Set(expanded);
  for (const node of targets) {
    next = expandedAfter(next, node, open, true);
    if (!open && node.item.kind === 'heading' && expanded.has(node.key)) {
      next.add(node.key);
    }
  }
  return next;
}

/** The pages, then Pinned, Open and each project with its epics. */
export function sidebarTree({
  navItems,
  tabs,
  projects,
  showEpics,
  onCloseAll,
}: {
  navItems: NavListItem[];
  tabs: TabsView;
  projects: ProjectNavItem[];
  showEpics: boolean;
  onCloseAll: () => void;
}): TreeNode<SidebarRow>[] {
  const nodes: TreeNode<SidebarRow>[] = navItems.map((item) => ({
    key: item.id,
    item: { kind: 'nav', item },
  }));
  const pinned = tabs.tabs.filter((tab) => tab.pinned);
  if (pinned.length > 0) {
    nodes.push({
      key: sectionKey('pinned'),
      item: { kind: 'heading', id: 'pinned', label: 'Pinned', icon: 'star' },
      children: pinned.map((tab) => ({
        key: issuePage(tab.key),
        item: { kind: 'issue', key: tab.key, nested: false },
      })),
    });
  }
  const open = tabs.tabs.filter((tab) => !tab.pinned);
  if (open.length > 0) {
    nodes.push({
      key: sectionKey('open'),
      item: {
        kind: 'heading',
        id: 'open',
        label: 'Open',
        count: open.length,
        actions: [{ label: 'Close all', onClick: onCloseAll }],
      },
      children: tabNodes(tabs),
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
}

/** What the user has folded (a group's fold is in the tabs store). */
export interface SidebarFolds {
  sections: readonly SidebarSection[];
  projects: readonly string[];
}

/** The tree's unfolded rows. */
export function sidebarExpanded(
  folds: SidebarFolds,
  groups: TabsView['groups'],
  projects: readonly ProjectNavItem[],
) {
  return new Set([
    ...SECTIONS.filter((id) => !folds.sections.includes(id)).map(sectionKey),
    ...groups.filter((g) => !g.collapsed).map((g) => groupKey(g.id)),
    ...projects
      .filter((p) => !folds.projects.includes(p.key))
      .map((p) => projectKey(p.key)),
  ]);
}

/** The tree's unfolded rows as what's folded, and the groups that changed. */
export function foldsFrom(
  expanded: ReadonlySet<string>,
  groups: TabsView['groups'],
  projects: readonly ProjectNavItem[],
) {
  return {
    sections: SECTIONS.filter((id) => !expanded.has(sectionKey(id))),
    projects: projects
      .filter((p) => !expanded.has(projectKey(p.key)))
      .map((p) => p.key),
    groups: groups.flatMap((group) => {
      const collapsed = !expanded.has(groupKey(group.id));
      return collapsed === group.collapsed ? [] : [{ id: group.id, collapsed }];
    }),
  };
}

/** What to unfold to bring these tabs into view. */
export function foldsHolding(
  tabs: Pick<TabsView, 'tabs' | 'groups'>,
  keys: readonly string[],
) {
  const shown = tabs.tabs.filter((tab) => keys.includes(tab.key));
  return {
    sections: shown.map((tab): SidebarSection =>
      tab.pinned ? 'pinned' : 'open',
    ),
    groups: tabs.groups.filter(
      (group) =>
        group.collapsed && shown.some((tab) => tab.groupId === group.id),
    ),
  };
}

/** ← and → fold a row with children, so the page doesn't get those keys. */
export const arrowsFold = (key: string, row: SidebarRow | undefined) =>
  (key === 'ArrowLeft' || key === 'ArrowRight') &&
  !!row &&
  row.kind !== 'nav' &&
  row.kind !== 'issue' &&
  row.kind !== 'epic';

/** Picking a row shows its page; headings and groups only fold. */
export const isPageRow = (row: SidebarRow) =>
  row.kind !== 'heading' && row.kind !== 'group';

/** A row's words and counts, as `SideRow` takes them. */
export interface SidebarRowView {
  label: string;
  tooltip?: string;
  badge?: number;
  trailing?: number | string;
  /** Unset: it has nothing to fold. */
  expanded?: boolean;
  closeLabel?: string;
}

/** What one row says, for the sidebar's state. */
export function sidebarRowView(
  row: SidebarRow,
  {
    expanded,
    issue,
    closeLabel,
  }: {
    expanded: boolean;
    /** An issue row's stored issue (absent until synced). */
    issue?: IssueRowBase;
    /** An issue row's × on hover. */
    closeLabel: string;
  },
): SidebarRowView {
  switch (row.kind) {
    case 'nav':
      return {
        label: row.item.label,
        badge: row.item.badge,
        trailing: row.item.trailing,
      };
    case 'heading':
      return { label: row.label, trailing: row.count, expanded };
    case 'group':
      return {
        label: row.name,
        tooltip: `${row.name} · ${plural(row.count, 'tab')}`,
        // Always, open or folded; its × takes its place on hover.
        trailing: String(row.count),
        expanded,
        closeLabel: `Close ${row.name}`,
      };
    case 'issue':
      return {
        label: issue?.summary ?? row.key,
        tooltip: issue
          ? `${shownKey(row.key)} · ${issue.summary} · ${issue.statusName}`
          : shownKey(row.key),
        closeLabel,
      };
    case 'project':
      return {
        label: row.name,
        // Its count: the epics listed under it.
        tooltip: `${row.name} · ${row.key} · ${plural(row.count, 'epic')}`,
        // Always, open or folded, but none for none.
        trailing: row.count > 0 ? String(row.count) : undefined,
        // No epics: nothing to fold.
        expanded: row.count > 0 ? expanded : undefined,
      };
    case 'epic':
      return {
        label: row.item.name,
        // Its count: your open issues in it; none (a project's other
        // epics, listed as they're followed): no count.
        tooltip:
          row.item.count > 0
            ? `${row.item.name} · ${plural(row.item.count, 'open issue')} of yours`
            : row.item.name,
        trailing: row.item.count > 0 ? String(row.item.count) : undefined,
      };
  }
}
