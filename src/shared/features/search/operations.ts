// The Search page (docs/plans/shell-redesign.md › 5, docs/ui-structure.md ›
// Search), Jira's text search, and the read worker.

import { z } from 'zod';
import { command, noInput, typed } from '../../operations';
import type { Issue } from '../../data/models';

const query = z.object({ query: z.string().optional() }).optional();

export const SEARCH_COMMANDS = {
  /**
   * Shows the Search page in the main window, on `query` (focusing its
   * field when it shows already); opens the window if needed. MCP and
   * plugins run it too.
   */
  'search.open': command({
    // The Search page: issues, comments, decisions.
    keys: 'Mod+Shift+K',
    host: 'main',
    title: 'Search',
    palette: {
      section: 'go',
      keywords: 'find search page issues comments code commits docs decisions',
    },
    input: query,
  }),
  /**
   * Forgets the recent searches the empty Search page lists (Recently
   * viewed's search pages; tabs keep theirs). An undo step from a window.
   */
  'search.clearHistory': command({
    host: 'main',
    title: 'Clear search history',
    palette: { section: 'app', keywords: 'recent searches forget' },
    input: noInput,
  }),
  /** The window's side of `search.open`: shows or focuses its Search page. */
  'search.show': command({
    host: 'window',
    title: 'Show search',
    input: query,
  }),
  /**
   * Online only: Jira's text search (`text ~`) on the query's plain words;
   * stores each issue found as one looked up by key (the `searched` list)
   * and returns their keys, newest first (default 20, at most 50). A
   * failure goes to the Errors page and is thrown. `typing` (⌘P, the link
   * pickers, as the user types): the last word a prefix, summary,
   * description and comments, default 8, the issues returned too and stored
   * in no list, a failure only thrown.
   */
  'search.jira': command({
    host: 'main',
    title: 'Search Jira',
    input: z.object({
      query: z.string(),
      /** Clamped by the search. */
      limit: z.number().optional(),
      again: z.boolean().optional(),
      typing: z.boolean().optional(),
    }),
    output: typed<{ keys: string[]; issues?: Issue[] }>(),
  }),
  /** The Search page's Search Jira, on its query: its button and ⌘K. */
  'search.searchJiraShown': command({
    host: 'window',
    title: 'Search Jira for this query',
    palette: { section: 'go', keywords: 'remote text not stored' },
    input: noInput,
  }),
  /**
   * Stops Relay's data process (the read worker, docs/data-layer.md › Read
   * worker), so the database file can go; windows read from main after.
   */
  'reads.stop': command({
    host: 'main',
    title: 'Stop the data process',
    input: noInput,
  }),
};
