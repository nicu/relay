// Issues: getting to one. Opening it (its page, a tab, a peek, the browser),
// copying what names it, and reading it from Jira (one issue, a JQL search,
// everything for offline).

import { z } from 'zod';
import { command, noInput, typed } from '../../operations';
import type { Issue } from '../../data/models';
import { FETCH_PHASES } from '../../stores';

const key = z.string();

export const ISSUE_NAVIGATION_COMMANDS = {
  /** The issue's Jira page, or with `commentId` that comment on it. */
  'issues.openInBrowser': command({
    keys: 'Mod+Enter',
    host: 'main',
    title: 'Open in browser',
    palette: { appliesTo: 'issue', title: 'Open {key} in browser' },
    input: z.object({ key, commentId: z.string().optional() }),
  }),
  /**
   * Shows an issue's page in the window's tab (its own tab with `tab`, as
   * ⌘-click and middle-click do). `reveal`: showing what an undo brought
   * back, so a tab it opens is no undo step of its own.
   */
  'issues.open': command({
    host: 'window',
    title: 'Open',
    palette: { appliesTo: 'issue', single: true, title: 'Open' },
    input: z.object({
      key,
      tab: z.boolean().optional(),
      reveal: z.boolean().optional(),
    }),
  }),
  /**
   * Shows an issue in a list's right panel without opening a tab: its Inbox
   * item, else My work's panel; else its page.
   */
  'issues.peek': command({
    keys: 'Space',
    host: 'window',
    title: 'Peek',
    palette: { appliesTo: 'issue', single: true, title: 'Peek' },
    input: z.object({ key }),
  }),
  /**
   * Opens an issue in a new tab: `key`, else the one shown (on its page, or
   * in a list's panel: Inbox, My work…).
   */
  'issues.openInTab': command({
    keys: 'Mod+Alt+Enter',
    host: 'window',
    title: 'Open in new tab',
    palette: { section: 'tabs', title: 'Open issue in new tab' },
    input: z.object({ key: key.optional() }).optional(),
  }),
  /** Opens the issue's web links in the browser. */
  'issues.openWebLinks': command({
    host: 'window',
    title: 'Open web links in browser',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Open web links of {key} in browser',
    },
    input: z.object({ key }),
  }),
  'issues.copyKey': command({
    keys: 'Mod+C',
    host: 'main',
    title: 'Copy key',
    palette: { appliesTo: 'issue', single: true, title: 'Copy {key}' },
    input: z.object({ key }),
  }),
  /** Copies the issue's Jira link, or with `commentId` the comment's. */
  'issues.copyLink': command({
    keys: 'Mod+Shift+C',
    host: 'main',
    title: 'Copy link',
    palette: { appliesTo: 'issue', single: true, title: 'Copy link to {key}' },
    input: z.object({ key, commentId: z.string().optional() }),
  }),
  /** Copies a new branch's name for the issue, by Settings › Repositories' pattern. */
  'issues.copyBranchName': command({
    host: 'main',
    title: 'Copy branch name',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Copy branch name for {key}',
    },
    input: z.object({ key }),
    output: typed<{ name: string }>(),
  }),
  /**
   * A list key pressed outside a list (⌘↵, ⇧⌘C), ⌘L or ⇧⌘J: runs it on the
   * issue the window shows, its page's or its open panel's.
   */
  'issues.runOnSelected': command({
    host: 'window',
    title: 'On the shown issue',
    input: z.object({
      id: z.enum([
        'issues.openInBrowser',
        'issues.copyLink',
        'issues.addRelation',
        'issues.openInAgent',
      ]),
    }),
  }),
  /**
   * Reads one issue again from Jira now: details, comments, links,
   * development. False when Jira didn't return it. `ifStale`: not asked by
   * hand, so the last try (found, not found or failed) holds for Sync every.
   */
  'issues.refresh': command({
    host: 'main',
    title: 'Refresh issues from Jira',
    palette: {
      appliesTo: 'issue',
      title: 'Refresh issue {key} from Jira',
      keywords: 'fetch sync reload',
    },
    input: z.object({ key, ifStale: z.boolean().optional() }),
    output: typed<boolean>(),
  }),
  /** Online only: runs JQL on Jira, stores the results, returns them. */
  'issues.jqlSearch': command({
    jiraSearch: true,
    host: 'main',
    title: 'Search Jira with JQL',
    input: z.object({ jql: z.string(), limit: z.number().optional() }),
    output: typed<Issue[]>(),
  }),
  /**
   * Online only: looks up one issue by key in Jira (⌘K's "Look up … in
   * Jira") and keeps it a while; `found: false` when Jira has no
   * such issue or the user can't see it.
   */
  'issues.lookup': command({
    host: 'main',
    title: 'Look up issue in Jira',
    input: z.object({
      key,
      /** `again`: asked by hand after it failed or found nothing. */
      again: z.boolean().optional(),
    }),
    output: typed<{ found: boolean; key: string }>(),
  }),
  /**
   * Everything an issue page shows, ready for offline: details and comment
   * threads, links and development, attachment images (default: every issue
   * in the assigned and involved lists, and in the sidebar's epics), then
   * the user's issues done before the sync window, newest first, 100 at a
   * time, going on where the last run stopped (`older`); only `phases` when
   * given (`FETCH_PHASES`); returns how many issues were stored.
   */
  'issues.fetchEverything': command({
    host: 'main',
    title: 'Fetch everything for offline',
    // Every phase, then each on its own.
    palette: {
      section: 'app',
      keywords: 'refresh sync download offline all',
      entries: [
        { title: 'Fetch for offline › Everything', params: undefined },
        { title: 'Fetch for offline › Epics', params: { phases: ['epics'] } },
        {
          title: 'Fetch for offline › Issues',
          params: { phases: ['details'] },
        },
        { title: 'Fetch for offline › Links', params: { phases: ['links'] } },
        { title: 'Fetch for offline › Images', params: { phases: ['images'] } },
        {
          title: 'Fetch for offline › Avatars',
          params: { phases: ['avatars'] },
        },
        {
          title: 'Fetch for offline › Older issues',
          params: { phases: ['older'] },
        },
      ],
    },
    input: z
      .object({
        keys: z.array(key).optional(),
        phases: z.array(z.enum(FETCH_PHASES)).optional(),
      })
      .optional(),
    output: typed<number>(),
  }),
  /** Stops a running Fetch Everything after the request in flight. */
  'issues.cancelFetchEverything': command({
    host: 'main',
    title: 'Stop fetching everything',
    input: noInput,
  }),
};
