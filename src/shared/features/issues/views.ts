// Issues: how a view shows them. Its layout (list, board, timeline,
// calendar), its display options, its filters, and how an issue's threads
// read (docs/epic-page.md).

import { z } from 'zod';
import { command, noInput, oneOf, typed } from '../../operations';
import { CALENDAR_BY, CALENDAR_LAYOUT_SHOWN } from '../../issue-calendar';
import type { CalendarBy } from '../../issue-calendar';
import type { IssueDisplay } from '../../issue-display';
import type { FilterField } from '../../issue-filters';

const FILTER_FIELDS: Record<FilterField, true> = {
  assignee: true,
  project: true,
  epic: true,
  status: true,
  type: true,
  release: true,
  priority: true,
  reporter: true,
  links: true,
  updated: true,
  created: true,
  worked: true,
  due: true,
  pr: true,
};

const CALENDAR_DATES: Record<CalendarBy, true> = {
  due: true,
  start: true,
  created: true,
  updated: true,
  release: true,
};

const view = z.string();
const filterField = oneOf(FILTER_FIELDS);

export const ISSUE_VIEW_COMMANDS = {
  /** Changes some of one view's display options; main merges the change. */
  'issues.setDisplay': command({
    host: 'main',
    title: 'View options',
    input: z.object({
      view,
      // Merged into the view's options, then normalised (`normalizeDisplay`):
      // what isn't an option is dropped there, as it always was.
      change: typed<Partial<IssueDisplay>>().optional(),
      /** Hides a status's empty board column, or shows it again (by name). */
      toggleStatus: z.string().optional(),
    }),
  }),
  /** Makes a view follow the default options again. */
  'issues.resetDisplay': command({
    host: 'main',
    title: 'Reset view options',
    input: z.object({ view }),
  }),
  /** Makes a view's current options the default for every view. */
  'issues.setDefaultDisplay': command({
    host: 'main',
    title: 'Set view options as default',
    input: z.object({ view }),
  }),
  /** An issue view as a list (an epic page: its Issues tab). */
  'issues.showList': command({
    // A page's right panel (an epic's, the Timesheet's), by its panes'
    // order: the page's own, then the selected issue.
    // An issue list's layout, by the view's name.
    keys: 'Mod+Alt+L',
    host: 'window',
    title: 'As list',
    palette: { section: 'view', title: 'Show as list' },
    input: noInput,
  }),
  /** An issue view as a board (an epic page: its Board tab). */
  'issues.showBoard': command({
    keys: 'Mod+Alt+B',
    host: 'window',
    title: 'As board',
    palette: { section: 'view', title: 'Show as board' },
    input: noInput,
  }),
  /** An epic page's issues on a timeline: burn-up and Gantt. */
  'issues.showTimeline': command({
    keys: 'Mod+Alt+T',
    host: 'window',
    title: 'As timeline',
    palette: { section: 'view', title: 'Show as timeline' },
    input: noInput,
  }),
  // The Calendar layout (docs/plans/notion-obsidian.md § 7).
  /** An issue view as a calendar: each issue on its due date. */
  'issues.showCalendar': command({
    // Only while the Calendar layout is offered.
    keys: CALENDAR_LAYOUT_SHOWN ? 'Mod+Alt+C' : undefined,
    host: 'window',
    title: 'As calendar',
    // Hidden with the layout (CALENDAR_LAYOUT_SHOWN): no ⌘K row.
    palette: CALENDAR_LAYOUT_SHOWN
      ? {
          section: 'view',
          title: 'Show as calendar',
          keywords: 'month week due date',
        }
      : undefined,
    input: noInput,
  }),
  /** Shows or hides the calendar feed's events on the issue calendar. */
  'issues.toggleCalendarEvents': command({
    host: 'window',
    title: 'Calendar events',
    // Hidden with the layout (CALENDAR_LAYOUT_SHOWN): no ⌘K row.
    palette: CALENDAR_LAYOUT_SHOWN
      ? {
          section: 'view',
          title: 'Show/hide calendar events',
          keywords: 'feed out of office day off',
        }
      : undefined,
    input: noInput,
  }),
  /** Which of their dates places issues on the calendar. */
  'issues.calendarBy': command({
    host: 'window',
    title: 'Calendar by',
    // Hidden with the layout (CALENDAR_LAYOUT_SHOWN): no ⌘K row.
    palette: CALENDAR_LAYOUT_SHOWN
      ? {
          section: 'view',
          entries: CALENDAR_BY.map(({ value, label }) => ({
            title: `Calendar by ${label}`,
            params: { by: value },
          })),
        }
      : undefined,
    input: z.object({ by: oneOf(CALENDAR_DATES) }),
  }),
  /**
   * Opens the filter bar's Filter menu (an epic's page, My work): the
   * fields to filter by, each its values; `field` opens that one's.
   */
  'issues.addFilter': command({
    keys: 'Mod+Shift+F',
    host: 'window',
    title: 'Filter issues…',
    palette: {
      section: 'view',
      keywords:
        'filter status type priority reporter blocked due updated worked on recently pull request',
    },
    input: z
      .object({
        // One the bar doesn't offer opens the menu of those it does.
        field: filterField.optional().catch(undefined),
      })
      .optional(),
  }),
  /** Clears every filter of the shown issue view, people included. */
  'issues.clearFiltersSelected': command({
    host: 'window',
    title: 'Clear filters',
    palette: { section: 'view', keywords: 'filter reset show all' },
    input: noInput,
  }),
  /** Sets one field's filter values of a view (none: lets all through); undoable. */
  'issues.setFilter': command({
    host: 'main',
    title: 'Filter issues',
    input: z.object({
      view,
      field: filterField,
      values: z.array(z.string()),
      /** Not an undo step (filters kept from before, moved over). */
      quiet: z.boolean().optional(),
    }),
  }),
  /**
   * One value of a view's filter on or off, from the filters as they are now
   * (several toggled in one open menu each count); a field that takes one
   * value (a date window) takes it in place of its value. Undoable.
   */
  'issues.toggleFilter': command({
    host: 'main',
    title: 'Filter issues',
    input: z.object({ view, field: filterField, value: z.string() }),
  }),
  /** Clears every filter of a view; undoable. */
  'issues.clearFilters': command({
    host: 'main',
    title: 'Clear filters',
    input: z.object({ view }),
  }),
  /**
   * Flips the shown issue view's ordering between ascending and descending
   * (its `direction` display option, so it's kept per view).
   */
  'issues.toggleSortDirection': command({
    // An issue view's ordering, ascending or descending.
    keys: 'Mod+Shift+O',
    host: 'window',
    title: 'Reverse sort order',
    palette: { section: 'view' },
    input: noInput,
  }),
  /**
   * Flips an issue's Comments and Activity between newest and oldest first
   * (preference `threadOldestFirst`, for every issue).
   */
  'issues.toggleThreadOrder': command({
    // An issue's Comments and Activity, newest or oldest first.
    keys: 'Mod+Alt+O',
    host: 'main',
    title: 'Reverse comments and activity order',
    palette: { section: 'view' },
    input: noInput,
  }),
  /**
   * An issue's Worklogs tab between the user's own and everyone's
   * (preference `worklogsMineOnly`, for every issue).
   */
  'issues.toggleOwnWorklogs': command({
    keys: 'Mod+Alt+Y',
    host: 'main',
    title: 'Show only my worklogs',
    palette: { section: 'view', keywords: 'everyone mine time logged' },
    input: noInput,
  }),
};
