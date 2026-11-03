// The sidebar as a tree: its rows' keys, the projects with their epics, the
// pages, Pinned, Open and Projects sections, what's folded, and each row's
// words.

import { plural } from '../../shared/format';
import { shownKey } from '../../shared/new-issue';
import { epicPage } from '../../shared/pages';
import { projectEpics } from '../../shared/projects';
import { issuePage, type TabsView } from '../../shared/tabs';
import { groupKey, type TreeNode } from '../../shared/tree';
import { epicView } from '../../shared/workflow';
import type { EpicNavItem } from '../presenters/EpicNavPresenter';
import type { NavListItem } from '../presenters/NavListPresenter';
import type {
  ProjectNavItem,
  SidebarRow,
  SidebarSection,
} from '../presenters/SidebarRowPresenter';
import type { IssueRowBase } from './issueRow';

const SECTIONS: SidebarSection[] = ['pinned', 'open', 'epics'];

const sectionKey = (id: SidebarSection) => `section:${id}`;
const projectKey = (key: string) => `project:${key}`;

/** A row's key in the tree. */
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

/** The pages, then Pinned, Open and each project with its epics. */
export function sidebarTree({
  navItems,
  tabs,
  projects,
  showEpics,
  onCloseAll,
  onCollapseAll,
  onExpandAll,
}: {
  navItems: NavListItem[];
  tabs: TabsView;
  projects: ProjectNavItem[];
  showEpics: boolean;
  onCloseAll: () => void;
  /** Projects' Collapse All and Expand All (`foldAllProjects`). */
  onCollapseAll: () => void;
  onExpandAll: () => void;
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
      item: {
        kind: 'heading',
        id: 'epics',
        label: 'Projects',
        // Only while a project has epics to fold.
        actions: projects.some((project) => project.epics.length > 0)
          ? [
              {
                id: 'collapse-all',
                label: 'Collapse All',
                icon: 'collapse-all',
                onClick: onCollapseAll,
              },
              {
                id: 'expand-all',
                label: 'Expand All',
                icon: 'expand-all',
                onClick: onExpandAll,
              },
            ]
          : undefined,
      },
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

/**
 * Projects' Collapse All (`folded`: every project folds, the section stays
 * open) and Expand All (the section and every project unfold).
 */
export function foldAllProjects(
  folds: SidebarFolds,
  projects: readonly ProjectNavItem[],
  folded: boolean,
): SidebarFolds {
  return folded
    ? { sections: folds.sections, projects: projects.map((p) => p.key) }
    : {
        sections: folds.sections.filter((id) => id !== 'epics'),
        projects: [],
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
    showCounts,
    issue,
    closeLabel,
  }: {
    expanded: boolean;
    showCounts: boolean;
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
        badge: showCounts ? row.item.badge : undefined,
        trailing: showCounts ? row.item.trailing : undefined,
      };
    case 'heading':
      return { label: row.label, trailing: row.count, expanded };
    case 'group':
      return {
        label: row.name,
        tooltip: `${row.name} · ${plural(row.count, 'tab')}`,
        trailing: expanded ? undefined : String(row.count),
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
        tooltip: `${row.name} · ${row.key}`,
        trailing:
          expanded || !showCounts || row.count === 0
            ? undefined
            : String(row.count),
        // No epics: nothing to fold.
        expanded: row.count > 0 ? expanded : undefined,
      };
    case 'epic':
      return {
        label: row.item.name,
        tooltip: row.item.name,
        // Your open issues in it; none (a project's other epics): no count.
        trailing:
          showCounts && row.item.count > 0 ? String(row.item.count) : undefined,
      };
  }
}
