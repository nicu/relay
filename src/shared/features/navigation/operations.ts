// Navigation and the window's UI (docs/commands.md): the pages, back and
// forward, the sidebar, the side panel and peek, find in page, lists'
// selection, and how each view shows (store `views`).

import { z } from 'zod';
import { command, noInput, typed } from '../../operations';
import type { ViewState } from '../../view-state';

const page = z.string();

export const NAVIGATION_COMMANDS = {
  /**
   * ⌘R: reads again from Jira everything the window shows now (the page's
   * list, the epic, the open issue, its comments, the inbox, worklogs).
   */
  'view.refresh': command({
    // ⌘R: run again: what's shown, read again from Jira.
    keys: 'Mod+R',
    host: 'window',
    title: 'Refresh',
    palette: {
      section: 'view',
      title: 'Refresh what’s shown from Jira',
      keywords: 'fetch sync reload',
    },
    input: noInput,
  }),
  // The Playbooks page (window): like the Skills page.
  'nav.playbooks': command({
    host: 'window',
    title: 'Playbooks',
    palette: {
      section: 'go',
      single: true,
      keywords: 'trigger git branch merged review',
    },
    input: noInput,
  }),
  /**
   * Changes how one view shows (store `views`, shared/view-state.ts): its
   * layout, folded groups or filter; `undefined` drops a part.
   */
  'views.set': command({
    host: 'main',
    title: 'Change view',
    input: z.object({
      view: z.string(),
      /** Normalised by the handler (`changeView`); none: no change. */
      change: typed<Partial<ViewState>>(),
    }),
  }),
  /** Folds one of a view's groups, or unfolds it again. */
  'views.toggleFold': command({
    host: 'main',
    title: 'Fold group',
    input: z.object({ view: z.string(), group: z.string() }),
  }),
  /** Opens Recently viewed, under the title bar's clock: any page, newest first. */
  'nav.recent': command({
    keys: 'Mod+Shift+H',
    host: 'window',
    title: 'Recently viewed',
    palette: { section: 'go' },
    input: noInput,
  }),
  /** ⌘P: go to an issue, recent first. */
  'view.quickOpen': command({
    keys: 'Mod+P',
    host: 'window',
    title: 'Go to issue…',
    palette: { section: 'go' },
    input: noInput,
  }),

  // Window UI
  'view.toggleSidebar': command({
    keys: 'Mod+\\',
    host: 'window',
    title: 'Show/hide sidebar',
    palette: { section: 'view' },
    input: noInput,
  }),
  /** Closes the sidebar entirely (no rail), or opens it as it was. */
  'view.toggleSidebarClosed': command({
    keys: 'Mod+Alt+Shift+\\',
    host: 'window',
    title: 'Close sidebar completely',
    palette: { section: 'view', keywords: 'hide sidebar rail open show' },
    input: noInput,
  }),
  /**
   * Folds the sidebar row `key` and every row under it; a section's rows
   * only, its heading staying open. No key: every section's (`foldAllUnder`).
   */
  'sidebar.collapseAll': command({
    host: 'window',
    title: 'Collapse all',
    palette: {
      section: 'view',
      title: 'Collapse all in sidebar',
      keywords: 'fold projects epics groups',
    },
    input: z.object({ key: z.string().optional() }).optional(),
  }),
  /** Unfolds the sidebar row `key` and every row under it; no key, all. */
  'sidebar.expandAll': command({
    host: 'window',
    title: 'Expand all',
    palette: {
      section: 'view',
      title: 'Expand all in sidebar',
      keywords: 'unfold projects epics groups',
    },
    input: z.object({ key: z.string().optional() }).optional(),
  }),
  'view.toggleSidePanel': command({
    keys: 'Mod+I',
    host: 'window',
    title: 'Show/hide side panel',
    palette: { section: 'view' },
    input: noInput,
  }),
  /**
   * The peek of a page with no rail (My work, Search, Standup): the issue
   * under the cursor beside the list, or closed; the header's toggle runs
   * it, as Space does on a row.
   */
  'view.togglePeek': command({
    host: 'window',
    title: 'Show/hide peek',
    palette: {
      section: 'view',
      keywords: 'peek preview selected issue side panel',
    },
    input: noInput,
  }),
  /** Opens ⌘K (closes it if open); with `query`, open with that typed. */
  'view.focusSearch': command({
    keys: 'Mod+K',
    host: 'window',
    title: 'Search or run command',
    input: z.object({ query: z.string().optional() }).optional(),
  }),
  /**
   * Find in page (⌘F): opens the find bar over the page, or selects its text
   * when open. Every page and the side panel; matches are highlighted.
   */
  'page.find': command({
    // ⌘F: find in the page, on every page; ⌘G its next match, ⇧⌘G the
    // previous (⇧↵ in the bar too).
    keys: 'Mod+F',
    host: 'window',
    title: 'Find…',
    palette: {
      section: 'view',
      title: 'Find in page',
      keywords: 'search text find in page highlight',
    },
    input: noInput,
  }),
  /** The find bar's next match (⌘G, ↵ in the bar), wrapping round. */
  'page.findNext': command({
    keys: 'Mod+G',
    host: 'window',
    title: 'Find next',
    palette: { section: 'view', keywords: 'search text find in page again' },
    input: noInput,
  }),
  /** The find bar's previous match (⇧↵ in the bar), wrapping round. */
  'page.findPrevious': command({
    keys: 'Mod+Shift+G',
    host: 'window',
    title: 'Find previous',
    palette: { section: 'view', keywords: 'search text find in page back' },
    input: noInput,
  }),
  /** Closes the find bar and clears its highlights (Esc in the bar). */
  'page.closeFind': command({
    host: 'window',
    title: 'Close find',
    input: noInput,
  }),
  'nav.back': command({
    // Back and forward in the shown tab; Recently viewed, any page.
    keys: 'Mod+[',
    host: 'window',
    title: 'Back',
    palette: { section: 'go' },
    input: noInput,
  }),
  'nav.forward': command({
    keys: 'Mod+]',
    host: 'window',
    title: 'Forward',
    palette: { section: 'go' },
    input: noInput,
  }),
  /** Shows a page by id (`inbox`, `my-work`, `timesheet`, `epic:ONE-12`). */
  'nav.open': command({
    host: 'window',
    title: 'Go to',
    input: z.object({ page }),
  }),
  /** The pages, each its own command so each has a shortcut (⌘1–⌘7). */
  'nav.inbox': command({
    // The pages: the sidebar's in its order, then the ones reached elsewhere.
    // The work pages, in the sidebar's order (shared/pages.ts › WORK_PAGES).
    keys: 'Mod+1',
    host: 'window',
    title: 'Inbox',
    palette: { section: 'go' },
    input: noInput,
  }),
  'nav.myWork': command({
    keys: 'Mod+2',
    host: 'window',
    title: 'My work',
    palette: { section: 'go' },
    input: noInput,
  }),
  /** Open issues in the site's projects that nobody has (docs/plans/projects.md). */
  'nav.triage': command({
    keys: 'Mod+3',
    host: 'window',
    title: 'Triage',
    palette: {
      section: 'go',
      keywords: 'unassigned pick up new work backlog grabs',
    },
    input: noInput,
  }),
  /**
   * The Releases page: each release line's shipped, current and next
   * release with their issues (docs/plans/releases-page.md).
   */
  'nav.releases': command({
    keys: 'Mod+6',
    host: 'window',
    title: 'Releases',
    palette: {
      section: 'go',
      keywords: 'release fix version shipped deployed current next train',
    },
    input: noInput,
  }),
  'nav.timesheet': command({
    keys: 'Mod+4',
    host: 'window',
    title: 'Timesheet',
    palette: { section: 'go' },
    input: noInput,
  }),
  'nav.activity': command({
    keys: 'Mod+5',
    host: 'window',
    title: 'Activity',
    palette: { section: 'go', keywords: 'heatmap commits git signals' },
    input: noInput,
  }),
  'nav.rules': command({
    host: 'window',
    title: 'Rules',
    palette: { section: 'go', keywords: 'automation inbox' },
    input: noInput,
  }),
  'nav.assistant': command({
    keys: 'Mod+7',
    host: 'window',
    title: 'Assistant',
    palette: { section: 'go', keywords: 'conversations ai chat' },
    input: noInput,
  }),
  /** The Skills page (Assistant › Skills). */
  'nav.skills': command({
    host: 'window',
    title: 'Skills',
    palette: { section: 'go', keywords: 'automation assistant prompts' },
    input: noInput,
  }),
  // Error log (docs/data-layer.md › Error log)
  /** The Errors page: every error kept, newest first. */
  'nav.errors': command({
    host: 'window',
    title: 'Errors',
    palette: {
      section: 'go',
      keywords: 'error log failed refused problems history',
    },
    input: noInput,
  }),
  // The Captures page (docs/plans/browser-bridge.md › Captures).
  'nav.captures': command({
    host: 'window',
    title: 'Captures',
    palette: {
      section: 'go',
      keywords:
        'screenshots videos recordings network har media browser captured',
    },
    input: noInput,
  }),
  /**
   * The main window tells main which page and tab it shows (store
   * `app.page`): undo returns to it, tab commands without an id act on it.
   */
  'nav.shown': command({
    host: 'main',
    title: 'Page shown',
    input: z.object({ page, tab: z.string().nullable().optional() }),
  }),
  /** What is open on the page (the Inbox item, a list's issue), kept for the next launch. */
  /** What is open on the shown page; `lists` merged by page (null forgets one). */
  'nav.rememberSelection': command({
    host: 'main',
    title: 'Remember selection',
    input: z.object({
      inboxItem: z.string().nullable().optional(),
      issue: z
        .object({ view: z.string().nullable(), key: z.string().nullable() })
        .nullable()
        .optional(),
      lists: z.record(z.string(), z.string().nullable()).nullable().optional(),
      history: z
        .object({ stack: z.array(z.string()), index: z.number() })
        .nullable()
        .optional(),
      tab: z.string().nullable().optional(),
    }),
  }),
  /** Undo / redo going back to where a step was made: the tab showing it, else here. */
  'nav.revisit': command({
    host: 'window',
    title: 'Go back to',
    input: z.object({ page }),
  }),
  'view.showSidePanel': command({
    host: 'window',
    title: 'Show side panel',
    input: noInput,
  }),
  /**
   * A list's X: ticks or unticks the row under the cursor (Inbox), or
   * adds it to or takes it out of the selection (issue lists and boards).
   * From ⌘K, the open item.
   */
  'list.toggleSelect': command({
    // View keys of every list (Inbox, issue lists and boards), handled by
    // the list with focus: the row under the cursor, or the selection. Open
    // in browser and Copy link also work on the issue the window shows.
    keys: 'X',
    host: 'window',
    title: 'Select/deselect',
    palette: { section: 'view', title: 'Select/deselect item' },
    input: noInput,
  }),
  /**
   * A list's Esc, or a click on the empty space under its rows, cards or
   * columns: nothing selected (Inbox: no row ticked), so the page's
   * selection is its own again (an epic's page: the epic, for the side
   * panel and its Assistant).
   */
  'list.clearSelection': command({
    keys: 'Escape',
    host: 'window',
    title: 'Deselect all',
    palette: { section: 'view', keywords: 'clear selection none unselect' },
    input: noInput,
  }),
  /**
   * An issue's event in the page's side panel (a draft's or the Activity
   * page's signal): its Activity tab (a comment's, Comments) scrolled to it,
   * by id, else by time (drafts made before ids); `tab` for one with no event
   * there (a worklog: Worklogs).
   */
  'panel.showEvent': command({
    host: 'window',
    title: 'Show in side panel',
    input: z.object({
      key: z.string(),
      id: z.string().optional(),
      at: z.number(),
      /** One the app doesn't know is dropped: the event's own tab. */
      tab: z.enum(['activity', 'worklogs']).optional().catch(undefined),
    }),
  }),
  /**
   * The shown page's View options (an issue view's, Inbox's, the
   * Timesheet's): the page answers, with its own menu.
   */
  'view.displayOptions': command({
    host: 'window',
    title: 'View options…',
    palette: { section: 'view', keywords: 'display group order show' },
    input: noInput,
  }),
  /** Main: the tab strip with one tab too (preference `alwaysShowTabs`). */
  'view.toggleAlwaysShowTabs': command({
    host: 'main',
    title: 'Always show tabs',
    palette: { section: 'view', keywords: 'tab strip bar one tab hide' },
    input: noInput,
  }),
  /** Closes the window it's run from. */
  'window.close': command({
    // ⌘W closes the shown tab, as in a browser; ⇧⌘W the window.
    keys: 'Mod+Shift+W',
    host: 'main',
    title: 'Close window',
    input: noInput,
  }),
};
