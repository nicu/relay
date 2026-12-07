// The sidebar as a tree: its rows' keys, the projects with their epics, the
// pages and Projects section, what's folded, and each row's words.

import { plural } from '../../shared/format';
import { epicPage, PROJECT_PAGE } from '../../shared/pages';
import { projectEpics } from '../../shared/projects';
import { expandedAfter, type TreeNode } from '../../shared/tree';
import { issuePage } from '../../shared/tabs';
import {
  clockLabel,
  timedIssues,
  type SuggestedEnd,
  type TimedIssue,
  type TimersState,
} from '../../shared/timers';
import { epicView, type EpicTone } from '../../shared/workflow';
import type { SideRowAction, IconName } from '../primitives';
import type { NavListItem } from './windowPage';
import { dayOf } from '../../shared/calendar';
import { commandTitle } from './commandEntry';

const SECTIONS: SidebarSection[] = ['timers', 'epics'];

const sectionKey = (id: SidebarSection) => `section:${id}`;
const projectKey = (key: string) => `project:${key}`;
/** The folded row at the end of Projects holding the hidden ones. */
const HIDDEN_PROJECTS = 'hidden-projects';

/** A row's key in the tree. */
/**
 * The rows that stand for what the page has selected or shows (an epic's
 * row, a project's), so the sidebar marks them: an epic by its key, a
 * project by its page.
 */
export function markedRows(items: readonly (string | null | undefined)[]) {
  const rows = new Set<string>();
  for (const item of items) {
    if (!item) continue;
    if (item.startsWith(PROJECT_PAGE))
      rows.add(projectKey(item.slice(PROJECT_PAGE.length)));
    else rows.add(epicPage(item));
  }
  return rows;
}

export const sidebarRowKey = (row: SidebarRow) => {
  switch (row.kind) {
    case 'nav':
    case 'epic':
      return row.item.id;
    case 'timer':
      // Its issue's page: picking it opens the issue.
      return issuePage(row.issueKey);
    case 'heading':
      return sectionKey(row.id);
    case 'project':
      return projectKey(row.key);
    case 'hidden':
      return HIDDEN_PROJECTS;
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
        label: 'Expand all',
        icon: 'expand-all',
        onClick: () => onFoldAll(key, true),
      }
    : {
        id: 'collapse-all',
        label: 'Collapse all',
        icon: 'collapse-all',
        onClick: () => onFoldAll(key, false),
      };

/**
 * The Projects heading's fold toggle, shown on hover: Expand All when every
 * project with epics is folded, else Collapse All. Nothing else gets one: a
 * project's epics are one level, which its chevron folds.
 */
export function withFoldToggles(
  nodes: readonly TreeNode<SidebarRow>[],
  expanded: ReadonlySet<string>,
  onFoldAll: (key: string, open: boolean) => void,
): TreeNode<SidebarRow>[] {
  return nodes.map((node) => {
    const { item } = node;
    if (item.kind !== 'heading' || item.id !== 'epics' || !foldsAll(node)) {
      return node;
    }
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

/** The pages, then each project with its epics (the tabs are the strip's). */
export function sidebarTree({
  navItems,
  projects,
  hiddenProjects = [],
  pinned = [],
  showEpics,
  timers,
}: {
  navItems: NavListItem[];
  /** The projects shown, pinned first (`arrangeProjects`). */
  projects: ProjectNavItem[];
  /** The hidden ones, in a folded Hidden row at the end. */
  hiddenProjects?: readonly ProjectNavItem[];
  pinned?: readonly string[];
  showEpics: boolean;
  /** The Timers section, while a timer runs (`timerSection`). */
  timers?: TreeNode<SidebarRow> | null;
}): TreeNode<SidebarRow>[] {
  const nodes: TreeNode<SidebarRow>[] = navItems.map((item) => ({
    key: item.id,
    item: { kind: 'nav', item },
  }));
  // After the pages, above Projects: it never moves with the projects' folds.
  if (timers) nodes.push(timers);
  // Each project of the site, or holding your issues' epics, with its epics.
  if (showEpics && projects.length + hiddenProjects.length > 0) {
    const hidden: TreeNode<SidebarRow>[] =
      hiddenProjects.length > 0
        ? [
            {
              key: HIDDEN_PROJECTS,
              item: { kind: 'hidden', count: hiddenProjects.length },
              // Their epics aren't read: just the rows, to open or show again.
              children: hiddenProjects.map((project) => ({
                key: projectKey(project.key),
                item: {
                  kind: 'project',
                  key: project.key,
                  name: project.name,
                  count: 0,
                  hidden: true,
                },
              })),
            },
          ]
        : [];
    nodes.push({
      key: sectionKey('epics'),
      item: { kind: 'heading', id: 'epics', label: 'Projects' },
      children: [
        ...projects.map((project) => ({
          key: projectKey(project.key),
          item: {
            kind: 'project' as const,
            key: project.key,
            name: project.name,
            count: project.epics.length,
            pinned: pinned.includes(project.key),
          },
          children: project.epics.map((epic) => ({
            key: epic.id,
            item: { kind: 'epic' as const, item: epic, nested: true },
          })),
        })),
        ...hidden,
      ],
    });
  }
  return nodes;
}

/** What the Timers section's rows and heading run. */
export interface TimerActions {
  /** Ends a running timer at its suggested end. */
  endAt: (id: string, at: number) => void;
  start: (issueKey: string) => void;
  stop: (issueKey: string) => void;
  switchTo: (issueKey: string) => void;
  hide: (issueKey: string) => void;
  stopAll: () => void;
}

/**
 * The sidebar's Timers section (docs/plans/playbooks.md › Timers), while an
 * issue was timed today: a row per issue with its day's real total (started
 * again, it resumes), opening its issue's page; the running first, with Stop
 * (and Stop Other Timers when several run) on hover, the stopped with Start and ×
 * (off the list until it runs again). Stop All on the heading while any
 * runs. Null when there's none. The day's totals are the Timesheet's.
 */
export function timerSection(
  state: TimersState,
  {
    now,
    actions,
    clock,
  }: {
    now: number;
    actions: TimerActions;
    /** A time as the user reads it: `16:40`. */
    clock: (at: number) => string;
  },
): TreeNode<SidebarRow> | null {
  const issues = timedIssues(state, dayOf(now), now);
  if (issues.length === 0) return null;
  const running = issues.filter((issue) => issue.running).length;
  // A section as Projects is: it folds, and its heading pins while its
  // rows scroll under it.
  return {
    key: sectionKey('timers'),
    item: {
      kind: 'heading',
      id: 'timers',
      label: 'Timers',
      actions:
        running > 0
          ? [
              {
                id: 'stop-all',
                label: commandTitle(
                  running > 1 ? 'timers.stopAll' : 'timers.stop',
                ),
                icon: 'stop',
                onClick: actions.stopAll,
              },
            ]
          : [],
    },
    children: issues.map((issue) =>
      timerRow(issue, {
        others: issue.running ? running > 1 : running > 0,
        end: state.suggested?.[issue.id],
        actions,
        clock,
      }),
    ),
  };
}

/** One issue's row in the Timers section, with its hover actions. */
function timerRow(
  issue: TimedIssue,
  {
    others,
    end,
    actions,
    clock,
  }: {
    others: boolean;
    end?: SuggestedEnd;
    actions: TimerActions;
    clock: (at: number) => string;
  },
): TreeNode<SidebarRow> {
  const key = issue.issueKey;
  const suggested = end && {
    id: issue.id,
    at: end.at,
    label: `End at ${clock(end.at)}`,
    reason: end.reason,
  };
  const running: SideRowAction[] = [
    ...(suggested
      ? [
          {
            id: 'end-at',
            label: `${suggested.label}: ${suggested.reason}`,
            icon: 'warning' as const,
            onClick: () => actions.endAt(suggested.id, suggested.at),
          },
        ]
      : []),
    ...(others
      ? [
          {
            id: 'switch',
            label: commandTitle('timers.switch'),
            icon: 'arrow-left-right' as const,
            onClick: () => actions.switchTo(key),
          },
        ]
      : []),
    {
      id: 'stop',
      label: commandTitle('timers.stop'),
      icon: 'stop',
      onClick: () => actions.stop(key),
    },
  ];
  const stopped: SideRowAction[] = [
    {
      id: 'start',
      label: commandTitle('timers.start'),
      icon: 'play',
      onClick: () => actions.start(key),
    },
    {
      id: 'remove',
      label: commandTitle('timers.hide'),
      icon: 'close',
      onClick: () => actions.hide(key),
    },
  ];
  return {
    key: issuePage(key),
    item: {
      kind: 'timer',
      issueKey: key,
      summary: issue.summary,
      running: issue.running,
      others,
      ...(suggested ? { suggested } : {}),
      elapsed: clockLabel(issue.seconds),
      actions: issue.running ? running : stopped,
    },
  };
}

/** What the user has folded. */
export interface SidebarFolds {
  sections: readonly SidebarSection[];
  projects: readonly string[];
  /** The Hidden row is open (folded until opened). */
  hiddenOpen?: boolean;
}

/** The tree's unfolded rows. */
export function sidebarExpanded(
  folds: SidebarFolds,
  projects: readonly ProjectNavItem[],
) {
  return new Set([
    ...SECTIONS.filter((id) => !folds.sections.includes(id)).map(sectionKey),
    ...projects
      .filter((p) => !folds.projects.includes(p.key))
      .map((p) => projectKey(p.key)),
    ...(folds.hiddenOpen ? [HIDDEN_PROJECTS] : []),
  ]);
}

/** The tree's unfolded rows as what's folded. */
export function foldsFrom(
  expanded: ReadonlySet<string>,
  projects: readonly ProjectNavItem[],
) {
  return {
    sections: SECTIONS.filter((id) => !expanded.has(sectionKey(id))),
    projects: projects
      .filter((p) => !expanded.has(projectKey(p.key)))
      .map((p) => p.key),
    hiddenOpen: expanded.has(HIDDEN_PROJECTS),
  };
}

/** ← and → fold a row with children, so the page doesn't get those keys. */
export const arrowsFold = (key: string, row: SidebarRow | undefined) =>
  (key === 'ArrowLeft' || key === 'ArrowRight') &&
  !!row &&
  row.kind !== 'nav' &&
  row.kind !== 'epic' &&
  row.kind !== 'timer';

/** Picking a row shows its page; headings only fold. */
export const isPageRow = (row: SidebarRow) =>
  row.kind !== 'heading' && row.kind !== 'hidden';

/** A row's words and counts, as `SideRow` takes them. */
export interface SidebarRowView {
  label: string;
  tooltip?: string;
  badge?: number;
  trailing?: number | string;
  /** Unset: it has nothing to fold. */
  expanded?: boolean;
}

/** What one row says, for the sidebar's state. */
export function sidebarRowView(
  row: SidebarRow,
  { expanded }: { expanded: boolean },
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
    case 'timer':
      return {
        label: row.summary || row.issueKey,
        tooltip: `${row.issueKey} ${row.summary} · ${row.elapsed} today${row.running ? ', running' : ''}${row.suggested ? `. Still on? ${row.suggested.reason}` : ''}`,
        trailing: row.elapsed,
      };
    case 'hidden':
      return {
        label: 'Hidden',
        tooltip: `${plural(row.count, 'hidden project')}: not in Triage, their lists not read`,
        trailing: String(row.count),
        expanded,
      };
    case 'project':
      return {
        label: row.name,
        tooltip: row.pinned ? `${row.name} · pinned` : undefined,
        // Always, open or folded, but none for none.
        trailing: row.count > 0 ? String(row.count) : undefined,
        // No epics: nothing to fold.
        expanded: row.count > 0 ? expanded : undefined,
      };
    case 'epic':
      return {
        label: row.item.name,
        // Its count: your open issues in it; none (a project's other
        // epics, listed as every project's are): no count.
        tooltip:
          row.item.count > 0
            ? `${row.item.name} · ${plural(row.item.count, 'open issue')} of yours`
            : row.item.name,
        trailing: row.item.count > 0 ? String(row.item.count) : undefined,
      };
  }
}

export interface EpicNavItem {
  id: string;
  name: string;
  tone: EpicTone;
  count: number;
}

export type SidebarSection = 'epics' | 'timers';
/** One row of the sidebar's tree. */
export type SidebarRow =
  | { kind: 'nav'; item: NavListItem }
  | {
      kind: 'heading';
      id: SidebarSection;
      label: string;
      icon?: IconName;
      count?: number;
      actions?: readonly SideRowAction[];
    }
  | {
      kind: 'project';
      key: string;
      name: string;
      count: number;
      /** First in Projects (`projects.pin`). */
      pinned?: boolean;
      /** Under the Hidden row (`projects.hide`). */
      hidden?: boolean;
      actions?: readonly SideRowAction[];
    }
  | {
      /** The folded row at the end of Projects holding the hidden ones. */
      kind: 'hidden';
      count: number;
    }
  | { kind: 'epic'; item: EpicNavItem; nested: boolean }
  | {
      /** A running timer (docs/plans/playbooks.md › Timers). */
      kind: 'timer';
      issueKey: string;
      summary: string;
      /** Its day's real total so far: `1:42`. */
      elapsed: string;
      running: boolean;
      /** Other timers run: Stop Other Timers is offered. */
      others: boolean;
      /** Running, it probably should have ended (`suggestTimerEnd`). */
      suggested?: { id: string; at: number; label: string; reason: string };
      actions?: readonly SideRowAction[];
    };

/** A project in the sidebar's Epics, with its epics. */
export interface ProjectNavItem {
  key: string;
  name: string;
  epics: EpicNavItem[];
}
