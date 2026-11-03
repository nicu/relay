// Issue reads: lists, search and one issue. They answer from SQLite at once
// (working offline) and refresh stale topics in the background; every result
// carries `syncedAt`.

import { z } from 'zod';
import type { QueryResult } from '../../../shared/data/queries';
import { filterIssues } from '../../../shared/issue-filters';
import { WORKED_ON_WINDOWS } from '../../../shared/worked-on';
import { topics } from '../../../shared/data/topics';
import { searchOperatorsText } from '../../../shared/issue-search';
import { runQuery } from '../../data/queries';
import type { McpToolDef } from '../types';
import { now, online } from './issue-helpers';
import {
  fail,
  issueKey,
  notStored,
  ok,
  read,
  tool,
  type McpToolDeps,
} from './shared';

/** How long get_issue waits for a first fetch of the description and comments. */
const FIRST_FETCH_WAIT = 8_000;
/** get_comments: how many it returns, unless asked, and at most. */
const COMMENTS_DEFAULT = 5;
const COMMENTS_MAX = 50;

const offlineJql =
  "Jira can't be reached right now, so JQL can't run. Use search_issues to search the issues stored locally by key, words or operators (from:, is:open, ...).";

/** The stored issue, waiting briefly for its first fetch; null: not stored. */
async function freshDetails(deps: McpToolDeps, key: string) {
  // Checked before `read`, whose background refresh would fetch any key.
  if (!runQuery(deps.queries, 'issueDetails', { key }).data) return null;
  let snapshot = read(deps, 'issueDetails', { key });
  // Description and comments are fetched on first read: wait briefly.
  if (snapshot.data?.detailsSyncedAt === null && online(deps)) {
    await Promise.race([
      deps.sync.refresh(topics.issue(key)).catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, FIRST_FETCH_WAIT)),
    ]);
    snapshot = read(deps, 'issueDetails', { key });
  }
  return snapshot;
}

/** Why the description and comments are missing, while they are. */
const notFetched = (deps: McpToolDeps, tool: string) =>
  online(deps)
    ? `The description and comments are still being fetched; call ${tool} again shortly.`
    : "The description and comments haven't been fetched yet and Jira can't be reached right now.";

/** A search hit with its excerpt as one string, matched words in **bold**. */
function searchHit({ match, ...issue }: QueryResult<'searchIssues'>[number]) {
  if (!match) return issue;
  return {
    ...issue,
    match: {
      field: match.field,
      ...(match.name ? { name: match.name } : {}),
      excerpt: match.excerpt
        .map((run) => (run.hit ? `**${run.text}**` : run.text))
        .join(''),
    },
  };
}

async function jqlSearch(deps: McpToolDeps, jql: string, limit?: number) {
  if (!online(deps)) return fail(offlineJql);
  try {
    const issues = await deps.commands.run(
      'issues.jqlSearch',
      { jql, limit },
      null,
    );
    return ok({
      count: issues?.length ?? 0,
      issues: issues ?? [],
      syncedAt: now(deps),
    });
  } catch (error) {
    if (!online(deps)) return fail(offlineJql);
    // The command words each failure itself: not connected, offline,
    // or Jira's own complaint about the query.
    return fail(error instanceof Error ? error.message : String(error));
  }
}

export function issueReadTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'list_issues',
      mode: 'read',
      description:
        "Lists the issues in one of the app's local lists, most recently updated first: `assigned` (My work: assigned to the user, open or recently done) or `involved` (assigned, reported or watched; what rules look at to decide Inbox, which get_inbox lists), optionally only those the user worked on in a window. Works offline. Use search_issues to find an issue by key or words, jql_search for anything else in Jira.",
      input: {
        view: z
          .enum(['assigned', 'involved'])
          .default('assigned')
          .describe('Which list: assigned (default) or involved.'),
        worked_on: z
          .enum(WORKED_ON_WINDOWS)
          .optional()
          .describe(
            'Only the issues the user worked on (logged work on, moved, commented on, edited or was assigned) this week, this month or last month: the filter bar’s Worked on.',
          ),
      },
      run: ({ view, worked_on }) => {
        const list = read(deps, 'issueList', { view });
        const issues = worked_on
          ? filterIssues(
              list.data,
              { worked: [worked_on] },
              now(deps),
              read(deps, 'workedOn', {}).data,
            )
          : list.data;
        return ok({
          view,
          ...(worked_on ? { worked_on } : {}),
          count: issues.length,
          issues,
          syncedAt: list.syncedAt,
        });
      },
    }),

    tool({
      name: 'search_issues',
      mode: 'read',
      description: `Full-text search of issues stored locally: every word must appear in the key, summary, description or comments (stemmed, so 'locations' finds 'location'; the last word also matches as a prefix). "Quoted phrases", -negation (before any term) and Gmail-style operators narrow it; values take quotes for spaces, names match from their start, me is the user:\n${searchOperatorsText()}\nBest matches first (key and summary weigh most), newest first when only operators are given. When the match is in the description, comments or a field, \`match\` says which (a field by \`name\`) and gives an excerpt with the matched words in **bold**. Fast and works offline, but only knows issues the app has stored (the user's lists and anything opened or found before), and descriptions, comments and fields only for issues whose details were fetched. Prefer jql_search for issues the user isn't involved in.`,
      input: {
        text: z
          .string()
          .min(1)
          .describe(
            'A key (ONE-12), words from the summary, description or comments, and operators: `from:me comment:"refresh token" is:open updated:>7d`.',
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('At most this many (default 8).'),
      },
      run: ({ text, limit }) => {
        const { data, syncedAt } = read(deps, 'searchIssues', { text, limit });
        const issues = data.map(searchHit);
        return ok({ count: issues.length, issues, syncedAt });
      },
    }),

    tool({
      name: 'jql_search',
      mode: 'read',
      // It reaches past what the app stores, so the user opts in.
      available: {
        now: () => deps.stores.get('app.preferences').mcpAllowJql,
        off: 'Jira searches are off in Relay. The user can allow them in Settings › MCP & integrations (Allow Jira searches); meanwhile search_issues searches the issues stored locally.',
      },
      description:
        'Runs a JQL query on Jira and returns the matching issues (they are also stored locally, so get_issue works on them afterwards). Needs a connection; offline it fails, and search_issues is the local alternative.',
      input: {
        jql: z
          .string()
          .min(1)
          .describe(
            'JQL, e.g. `project = ONE AND status = "In Review" ORDER BY updated DESC`.',
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe('At most this many (default 50).'),
      },
      run: ({ jql, limit }) => jqlSearch(deps, jql, limit),
    }),

    tool({
      name: 'get_issue',
      mode: 'read',
      description:
        "One issue in full: its fields (reporter, fix versions, estimate), the description and comments as Markdown, related issues (parent, subtasks, issue links), web links, Jira's Development info (branches, pull requests, commits, builds; null when none), and recent activity (30 days) with each event's level (`needs_me` or `hidden`) and the rules that decided it. The issue must be stored locally: find keys with search_issues, list_issues or jql_search first.",
      input: { key: issueKey },
      run: async ({ key }) => {
        const upper = key.trim().toUpperCase();
        const snapshot = await freshDetails(deps, upper);
        if (!snapshot) return fail(notStored(upper));
        const details = snapshot.data;
        if (!details) return fail(`${upper} isn't stored locally any more.`);
        return ok({
          ...details,
          ...(details.detailsSyncedAt === null
            ? { note: notFetched(deps, 'get_issue') }
            : {}),
          syncedAt: snapshot.syncedAt,
        });
      },
    }),

    tool({
      name: 'get_comments',
      mode: 'read',
      description:
        "The newest comments on an issue, oldest of them first, with each one's author, date and Markdown body. `total` says how many it has. Prefer it to get_issue when only the conversation matters, such as answering the last comment. The issue must be stored locally: find keys with search_issues, list_issues or jql_search first.",
      input: {
        key: issueKey,
        limit: z
          .number()
          .int()
          .min(1)
          .max(COMMENTS_MAX)
          .default(COMMENTS_DEFAULT)
          .describe(
            `How many, newest first counted (default ${COMMENTS_DEFAULT}).`,
          ),
      },
      run: async ({ key, limit }) => {
        const upper = key.trim().toUpperCase();
        const snapshot = await freshDetails(deps, upper);
        if (!snapshot) return fail(notStored(upper));
        const details = snapshot.data;
        if (!details) return fail(`${upper} isn't stored locally any more.`);
        return ok({
          key: upper,
          total: details.comments.length,
          // ADF never reaches a tool: `body` is the Markdown.
          comments: details.comments
            .slice(-limit)
            .map(({ adf: _adf, ...comment }) => comment),
          ...(details.detailsSyncedAt === null
            ? { note: notFetched(deps, 'get_comments') }
            : {}),
          syncedAt: snapshot.syncedAt,
        });
      },
    }),
  ];
}
