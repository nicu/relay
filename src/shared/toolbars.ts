// Customize toolbar (docs/toolbars.md): each kind of header's controls, by
// id, and which of them a fresh install keeps in the header's ⋯. A hidden
// control stays one click away in that ⋯, and its shortcut and ⌘K row keep
// working. What isn't listed can't be hidden: the calendar's Today ‹ › and
// Day | Week | Month, a draft's Publish, Inbox's triage, the panel toggle.

import { moduleOn, type ModuleId, type ModulesOn } from './modules';
import type { PageView } from './pages';

export type ToolbarId = 'issue' | 'issues' | 'inbox' | 'timesheet';

export interface ToolbarItem {
  id: string;
  /** Its row in the checklist. */
  label: string;
  /** Listed only while this module is on. */
  module?: ModuleId;
  /** Listed by ⌘K only on the pages that draw it (by the page's id). */
  drawnOn?: (page: string) => boolean;
}

export interface ToolbarDefinition {
  id: ToolbarId;
  /** The checklist's heading where a page has more than one. */
  title: string;
  items: readonly ToolbarItem[];
  /** In the ⋯ until the user chooses otherwise. */
  hidden: readonly string[];
}

export const TOOLBARS: Record<ToolbarId, ToolbarDefinition> = {
  // As Linear's: the star and the daily verbs; the rest in the ⋯.
  issue: {
    id: 'issue',
    title: 'Issue',
    items: [
      { id: 'pin', label: 'Pin' },
      { id: 'timer', label: 'Start timer' },
      { id: 'logTime', label: 'Log time' },
      { id: 'attach', label: 'Attach file' },
      { id: 'copyLink', label: 'Copy link' },
      { id: 'openInTab', label: 'Open in tab' },
      { id: 'openInBrowser', label: 'Open in browser' },
      // An epic's page draws its list's New issue in the epic's header.
      {
        id: 'newIssue',
        label: 'New issue',
        drawnOn: (page) => page.startsWith('epic:'),
      },
    ],
    hidden: ['attach', 'copyLink', 'openInBrowser'],
  },
  // My work, Triage, an epic's and a project's issues: the same controls.
  issues: {
    id: 'issues',
    title: 'Issue lists',
    items: [
      { id: 'newIssue', label: 'New issue' },
      { id: 'display', label: 'View' },
      { id: 'layout', label: 'Layouts' },
      {
        id: 'views',
        label: 'My work | Standup',
        module: 'standup',
        drawnOn: (page) => page === 'my-work',
      },
    ],
    hidden: [],
  },
  inbox: {
    id: 'inbox',
    title: 'Inbox',
    items: [
      { id: 'rules', label: 'Rules', module: 'rules' },
      { id: 'display', label: 'View' },
      { id: 'filter', label: 'Filter' },
    ],
    hidden: [],
  },
  timesheet: {
    id: 'timesheet',
    title: 'Timesheet',
    items: [
      { id: 'export', label: 'Export', module: 'plugins' },
      { id: 'drafts', label: 'Drafts' },
      { id: 'display', label: 'View' },
    ],
    hidden: [],
  },
};

export const TOOLBAR_IDS = Object.keys(TOOLBARS) as ToolbarId[];

/** Each toolbar's hidden controls, by id. */
export type ToolbarsHidden = Record<ToolbarId, readonly string[]>;

export const TOOLBARS_DEFAULT: ToolbarsHidden = Object.fromEntries(
  TOOLBAR_IDS.map((id) => [id, TOOLBARS[id].hidden]),
) as ToolbarsHidden;

/** A stored value, kept to known toolbars and controls; else the default. */
export function readToolbars(
  value: unknown,
  fallback: ToolbarsHidden,
): ToolbarsHidden {
  const stored =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  return Object.fromEntries(
    TOOLBAR_IDS.map((id) => {
      const list = stored[id];
      if (!Array.isArray(list)) return [id, fallback[id]];
      const known = new Set(TOOLBARS[id].items.map((item) => item.id));
      return [
        id,
        list.filter((one): one is string => known.has(one as string)),
      ];
    }),
  ) as ToolbarsHidden;
}

/** A toolbar's hidden controls after hiding or showing `items`. */
export function toolbarWithHidden(
  hidden: readonly string[],
  items: readonly string[],
  hide: boolean,
): string[] {
  const rest = hidden.filter((one) => !items.includes(one));
  return hide ? [...rest, ...items] : rest;
}

/**
 * The controls a toolbar's checklist lists while these modules are on:
 * those its bar draws (`drawn`, the ids a Configure toolbar… sends), else
 * (⌘K) those it may draw on this page (`page`'s id).
 */
export const toolbarItems = (
  id: ToolbarId,
  modules?: ModulesOn,
  { page, drawn }: { page?: string; drawn?: readonly string[] } = {},
) =>
  TOOLBARS[id].items.filter(
    (item) =>
      moduleOn(modules, item.module ?? null) &&
      (drawn
        ? drawn.includes(item.id)
        : !item.drawnOn || page === undefined || item.drawnOn(page)),
  );

/**
 * The toolbars a page draws, its own first (what ⌘K's Customize toolbar…
 * opens): a list's, then the issue a peek or its panel shows.
 */
export function toolbarsOf(
  page: Pick<
    PageView,
    'id' | 'issuesPage' | 'epicPage' | 'activeIssue' | 'searchQuery'
  >,
): ToolbarId[] {
  if (page.id === 'inbox') return ['inbox', 'issue'];
  if (page.id === 'timesheet') return ['timesheet', 'issue'];
  if (page.epicPage) return ['issue', 'issues'];
  if (page.issuesPage) return ['issues', 'issue'];
  if (page.activeIssue || page.searchQuery !== null) return ['issue'];
  return [];
}
