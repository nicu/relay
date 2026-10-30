// Read tools: issues, Inbox, worklogs, notifications, sync, settings and
// approval requests. They answer from SQLite at once (working offline) and
// refresh stale topics in the background; every result carries `syncedAt`.

import { z } from 'zod';
import { isoDate, startOfWeek } from '../../../shared/calendar';
import { searchOperatorsText } from '../../../shared/issue-search';
import { MCP_REQUEST_TTL } from '../../../shared/mcp';
import type { PreferenceKey } from '../../../shared/settings';
import { topics } from '../../../shared/data/topics';
import { runQuery } from '../../data/queries';
import type { McpToolDef } from '../types';
import {
  fail,
  isJiraWrite,
  issueKey,
  JIRA_SYNC,
  notStored,
  ok,
  read,
  tool,
  type McpToolDeps,
} from './shared';

/**
 * The preferences settings_get shows: what reading issues, worklogs and rules
 * needs (the calendar, sync and keep windows). Never the MCP server's own
 * settings, the Assistant's, linked repositories or anything else with a path
 * or a URL.
 */
const SHOWN_PREFERENCES = [
  'weekStartsOn',
  'timeFormat',
  'workingHours',
  'breakMinutes',
  'workingDays',
  'daysOff',
  'syncEveryMinutes',
  'keepDays',
  'rulesRunAfterSync',
  'notifyFor',
] as const satisfies readonly PreferenceKey[];

/** How long get_issue waits for a first fetch of the description and comments. */
const FIRST_FETCH_WAIT = 8_000;
/** get_comments: how many it returns, unless asked, and at most. */
const COMMENTS_DEFAULT = 5;
const COMMENTS_MAX = 50;

const offlineJql =
  "Jira can't be reached right now, so JQL can't run. Use search_issues to search the issues stored locally by key, words or operators (from:, is:open, ...).";

export function readTools(deps: McpToolDeps): McpToolDef[] {
  const now = () => (deps.now ?? Date.now)();
  const online = () => deps.online?.() ?? true;

  /** The stored issue, waiting briefly for its first fetch; null: not stored. */
  const freshDetails = async (key: string) => {
    // Checked before `read`, whose background refresh would fetch any key.
    if (!runQuery(deps.queries, 'issueDetails', { key }).data) return null;
    let snapshot = read(deps, 'issueDetails', { key });
    // Description and comments are fetched on first read: wait briefly.
    if (snapshot.data?.detailsSyncedAt === null && online()) {
      await Promise.race([
        deps.sync.refresh(topics.issue(key)).catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, FIRST_FETCH_WAIT)),
      ]);
      snapshot = read(deps, 'issueDetails', { key });
    }
    return snapshot;
  };
  /** Why the description and comments are missing, while they are. */
  const notFetched = (tool: string) =>
    online()
      ? `The description and comments are still being fetched; call ${tool} again shortly.`
      : "The description and comments haven't been fetched yet and Jira can't be reached right now.";

  return [
    tool({
      name: 'list_issues',
      mode: 'read',
      description:
        "Lists the issues in one of the app's local lists, most recently updated first: `assigned` (My work: assigned to the user, open or recently done) or `involved` (assigned, reported or watched; what rules look at to decide Inbox, which get_inbox lists). Works offline. Use search_issues to find an issue by key or words, jql_search for anything else in Jira.",
      input: {
        view: z
          .enum(['assigned', 'involved'])
          .default('assigned')
          .describe('Which list: assigned (default) or involved.'),
      },
      run: ({ view }) => {
        const { data, syncedAt } = read(deps, 'issueList', { view });
        return ok({ view, count: data.length, issues: data, syncedAt });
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
        // The excerpt as one string, matched words in **bold**.
        const issues = data.map(({ match, ...issue }) =>
          match
            ? {
                ...issue,
                match: {
                  field: match.field,
                  ...(match.name ? { name: match.name } : {}),
                  excerpt: match.excerpt
                    .map((run) => (run.hit ? `**${run.text}**` : run.text))
                    .join(''),
                },
              }
            : issue,
        );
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
      run: async ({ jql, limit }) => {
        if (!online()) return fail(offlineJql);
        try {
          const issues = await deps.commands.run(
            'issues.jqlSearch',
            { jql, limit },
            null,
          );
          return ok({
            count: issues?.length ?? 0,
            issues: issues ?? [],
            syncedAt: now(),
          });
        } catch (error) {
          if (!online()) return fail(offlineJql);
          // The command words each failure itself: not connected, offline,
          // or Jira's own complaint about the query.
          return fail(error instanceof Error ? error.message : String(error));
        }
      },
    }),

    tool({
      name: 'get_issue',
      mode: 'read',
      description:
        "One issue in full: its fields (reporter, fix versions, estimate), the description and comments as Markdown, related issues (parent, subtasks, issue links), web links, Jira's Development info (branches, pull requests, commits, builds; null when none), and recent activity (30 days) with each event's level (`needs_me` or `hidden`) and the rules that decided it. The issue must be stored locally: find keys with search_issues, list_issues or jql_search first.",
      input: { key: issueKey },
      run: async ({ key }) => {
        const upper = key.trim().toUpperCase();
        const snapshot = await freshDetails(upper);
        if (!snapshot) return fail(notStored(upper));
        const details = snapshot.data;
        if (!details) return fail(`${upper} isn't stored locally any more.`);
        return ok({
          ...details,
          ...(details.detailsSyncedAt === null
            ? { note: notFetched('get_issue') }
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
        const snapshot = await freshDetails(upper);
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
            ? { note: notFetched('get_comments') }
            : {}),
          syncedAt: snapshot.syncedAt,
        });
      },
    }),

    tool({
      name: 'get_inbox',
      mode: 'read',
      description:
        "The user's inbox, as the app shows it: `items` (what needs the user now, newest first), `snoozed`, and `clearedToday`. Each item has an `id` (`issue:ONE-12`, `rule:<ruleId>:<subject>`, `ask:…`, `request:<id>`) that the inbox_* tools take, its group, issue, headline event, the rule that put it there, and whether it's unread. `ruleNames` maps rule ids to names.",
      input: {},
      run: () => {
        const { data, syncedAt } = read(deps, 'inbox', {});
        return ok({ ...data, syncedAt });
      },
    }),

    tool({
      name: 'get_worklogs',
      mode: 'read',
      description:
        "The user's own worklogs for one week (Monday to Sunday), by start time, with the issue and seconds logged. Defaults to this week.",
      input: {
        week: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, 'a date as YYYY-MM-DD')
          .optional()
          .describe('Any date in the week, as YYYY-MM-DD (default: today).'),
      },
      run: ({ week }) => {
        const monday = startOfWeek(week ?? isoDate(new Date(now())));
        const { data, syncedAt } = read(deps, 'worklogs', { week: monday });
        const seconds = data.reduce((sum, log) => sum + log.seconds, 0);
        return ok({
          week: monday,
          totalSeconds: seconds,
          worklogs: data,
          syncedAt,
        });
      },
    }),

    tool({
      name: 'get_notifications',
      mode: 'read',
      description:
        'Desktop notifications the app has shown (or held for quiet hours), newest first, each with its title, body, issue and the rule behind it.',
      input: {
        limit: z
          .number()
          .int()
          .min(1)
          .max(1000)
          .optional()
          .describe('At most this many (default 200).'),
      },
      run: ({ limit }) => {
        const { data, syncedAt } = read(deps, 'notifications', { limit });
        return ok({ count: data.length, notifications: data, syncedAt });
      },
    }),

    tool({
      name: 'get_sync_status',
      mode: 'read',
      description:
        "Whether Jira is reachable, and each synced topic's state (`idle`, `syncing`, `error`, `offline`) with `lastSyncedAt` (epoch ms) and any error. Use it to judge how fresh other results are, or why a refresh did nothing.",
      input: {},
      run: () =>
        ok({ online: online(), topics: deps.sync.status(), syncedAt: now() }),
    }),

    tool({
      name: 'refresh',
      mode: 'read',
      description:
        "Asks the app to re-sync its lists, Inbox and this week's worklogs from Jira now, and waits for it. Reads already refresh stale data on their own; use this only when the user expects something that just changed in Jira.",
      input: {},
      run: async () => {
        if (!online()) {
          return fail(
            "Jira can't be reached right now; the local data is what the app last synced (see get_sync_status).",
          );
        }
        await deps.commands.run('issues.refresh', undefined, null);
        return ok({
          message: 'Refreshed.',
          topics: deps.sync.status(),
          syncedAt: now(),
        });
      },
    }),

    tool({
      name: 'settings_get',
      mode: 'read',
      description:
        "The user's calendar and sync preferences: week start, time format, working hours, break, working days, days off, sync interval, how many days data is kept, whether rules run after sync, and what notifies. Read only: the user changes them in Settings; no tool can.",
      input: {},
      run: () => {
        const prefs = deps.stores.get('app.preferences');
        return ok({
          preferences: Object.fromEntries(
            SHOWN_PREFERENCES.map((key) => [key, prefs[key]]),
          ),
          syncedAt: now(),
        });
      },
    }),

    tool({
      name: 'get_request',
      mode: 'read',
      description:
        'The state of a write that waits for approval (the `requestId` a write tool returned with `status: "pending"`): `pending`, `approved` (with its `result`, or an `error`), `denied` or `expired` (after 24 hours).',
      input: {
        id: z.string().min(1).describe('The requestId.'),
      },
      run: ({ id }, caller) => {
        const found = deps.requests.get(id);
        // Another client's request is none of this one's business.
        const request = found?.clientId === caller.client.id ? found : null;
        if (!request) {
          return fail(
            `No request with id ${id}. Requests are kept for a week; check the id the write tool returned.`,
          );
        }
        const {
          args: _args,
          call: _call,
          clientId: _clientId,
          ...shown
        } = request;
        return ok({
          ...shown,
          ...(request.status === 'approved' && isJiraWrite(request.call)
            ? { jira: JIRA_SYNC }
            : {}),
          expiresAt: request.createdAt + MCP_REQUEST_TTL,
          syncedAt: now(),
        });
      },
    }),
  ];
}
