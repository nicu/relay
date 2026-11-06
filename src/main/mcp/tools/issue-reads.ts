// Issue reads: lists, search and one issue. They answer from SQLite at once
// (working offline) and refresh stale topics in the background; every result
// carries `syncedAt`.

import { z } from 'zod';
import type { EpicChild } from '../../../shared/data/issue-models';
import type { FoundComment } from '../../../shared/data/models';
import type { QueryResult } from '../../../shared/data/queries';
import { filterIssues } from '../../../shared/issue-filters';
import { WORKED_ON_WINDOWS } from '../../../shared/worked-on';
import { topics } from '../../../shared/data/topics';
import { epicList } from '../../../shared/data/queries';
import { jqlAsSearch, searchOperatorsText } from '../../../shared/issue-search';
import { runQuery } from '../../data/queries';
import type { McpToolDef } from '../types';
import { now, online } from './issue-helpers';
import {
  fail,
  issueKey,
  notStored,
  dateTime,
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
/** list_comments: how many it returns, unless asked, and at most. */
const LIST_COMMENTS_DEFAULT = 100;
const LIST_COMMENTS_MAX = 500;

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

/** The epic's issues, waiting briefly for a first fetch of them. */
async function freshEpic(deps: McpToolDeps, key: string) {
  let snapshot = read(deps, 'epicPage', { key });
  if (snapshot.data.children.length === 0 && online(deps)) {
    await Promise.race([
      deps.sync.refresh(topics.list(epicList(key))).catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, FIRST_FETCH_WAIT)),
    ]);
    snapshot = read(deps, 'epicPage', { key });
  }
  return snapshot;
}

/** An epic's issue as list_epic_issues gives it: what a row of it says. */
const epicIssue = (issue: EpicChild) => ({
  key: issue.key,
  summary: issue.summary,
  status: issue.status.name,
  type: issue.type,
  ...(issue.assignee ? { assignee: issue.assignee.name } : {}),
  ...(issue.priority ? { priority: issue.priority } : {}),
  ...(issue.points !== undefined ? { points: issue.points } : {}),
  ...(issue.fixVersions.length ? { fixVersions: issue.fixVersions } : {}),
  ...(issue.dueDate ? { dueDate: issue.dueDate } : {}),
  updatedAt: new Date(issue.updatedAt).toISOString(),
});

/** Who wrote a comment → whom it mentions: how an answer leads with it. */
const byline = ({ author, mentions }: FoundComment) =>
  [author?.name ?? 'Someone', mentions.map((p) => p.name).join(', ')]
    .filter(Boolean)
    .join(' → ');

/** What's left of JQL in a search: comparisons, AND/OR, ORDER BY. */
const looksLikeJql = (text: string) =>
  /\s(?:=|!=|~|<=?|>=?)\s|\b(?:AND|OR)\b|\bORDER\s+BY\b/.test(text);

const notJql =
  'search_issues takes words and operators, not JQL: `epic:PAY-7 status:"In progress" is:open updated:>7d`. list_epic_issues lists an epic’s issues in full.';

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

/**
 * JQL, from the stored copy when it can answer (fast, offline), else from
 * Jira (`issues.jqlSearch`); Jira only when the user allows MCP to reach it.
 */
async function jqlSearch(
  deps: McpToolDeps,
  jql: string,
  limit?: number,
  fromJira?: boolean,
) {
  const allowed = deps.stores.get('app.preferences').mcpAllowJql;
  if (fromJira && !allowed) return fail(jiraOff);
  if (fromJira && !online(deps)) return fail(offlineJql);
  try {
    const result = await deps.commands.run(
      'issues.jqlSearch',
      { jql, limit, source: fromJira ? 'jira' : allowed ? 'auto' : 'local' },
      null,
    );
    if (!result) return fail('The JQL search didn’t answer.');
    const unsupported = result.unsupported.map(({ clause, reason }) => ({
      clause,
      reason,
    }));
    return ok({
      count: result.issues.length,
      issues: result.issues,
      ...(result.more ? { more: true } : {}),
      source: result.source,
      ...(result.partial ? { partial: true } : {}),
      ...(unsupported.length ? { unsupported } : {}),
      note: jqlNote(result, allowed, online(deps)),
      syncedAt: now(deps),
    });
  } catch (error) {
    // The command words each failure itself: not connected, offline,
    // Relay's or Jira's own complaint about the query.
    return fail(error instanceof Error ? error.message : String(error));
  }
}

const jiraOff =
  'Jira searches are off in Relay, so jql_search answers from the issues stored locally only. The user can allow them in Settings › MCP & integrations (Allow Jira searches).';

/** What a JQL answer covers, for the model reading it. */
function jqlNote(
  result: { source: 'local' | 'jira'; partial: boolean },
  allowed: boolean,
  online: boolean,
): string {
  if (result.source === 'jira') {
    return 'Answered by Jira; the issues are stored, so get_issue works on them.';
  }
  if (result.partial) {
    const why = !allowed
      ? 'Jira searches are off in Relay'
      : online
        ? 'Jira was asked'
        : "Jira can't be reached right now";
    return `Partial: Relay's stored copy can't answer the clauses in \`unsupported\` (${why}), so these are the stored issues that may match.`;
  }
  return allowed
    ? "Answered from the issues Relay stores (the user's lists and what was opened or found before). Pass fromJira: true for every issue in Jira."
    : "Answered from the issues Relay stores (the user's lists and what was opened or found before); Jira searches are off in Relay.";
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
        // Written as JQL (`parent = PAY-7`): read as its operators, and say
        // so, so the next search is written that way.
        const asOperators = jqlAsSearch(text);
        const query = asOperators ?? text;
        const { data, syncedAt } = read(deps, 'searchIssues', {
          text: query,
          limit,
        });
        const issues = data.map(searchHit);
        return ok({
          count: issues.length,
          issues,
          ...(asOperators ? { readAs: asOperators } : {}),
          ...(issues.length === 0 && looksLikeJql(query)
            ? { note: notJql }
            : {}),
          syncedAt,
        });
      },
    }),

    tool({
      name: 'list_epic_issues',
      mode: 'read',
      description:
        "Every issue in an epic, in Jira's order, each with its status, type, assignee, priority, story points, fix versions and due date, and the epic's progress (counts by status category). Works offline from what the app stores; the first time, it waits briefly for Jira. Use it for questions about an epic's issues: search_issues returns at most 50.",
      input: { key: issueKey.describe("The epic's key, e.g. PAY-776.") },
      run: async ({ key }) => {
        const upper = key.trim().toUpperCase();
        const snapshot = await freshEpic(deps, upper);
        const { children, progress } = snapshot.data;
        if (children.length === 0) {
          const epic = runQuery(deps.queries, 'issueDetails', {
            key: upper,
          }).data;
          if (!epic) return fail(notStored(upper));
          return ok({
            key: upper,
            count: 0,
            issues: [],
            note:
              epic.issue.type.toLowerCase() === 'epic'
                ? online(deps)
                  ? 'No issues stored for this epic yet; its issues are being fetched, call list_epic_issues again shortly.'
                  : "No issues stored for this epic, and Jira can't be reached right now."
                : `${upper} is a ${epic.issue.type}, not an epic; get_issue lists its subtasks and links.`,
            syncedAt: snapshot.syncedAt,
          });
        }
        return ok({
          key: upper,
          count: children.length,
          progress,
          issues: children.map(epicIssue),
          syncedAt: snapshot.syncedAt,
        });
      },
    }),

    tool({
      name: 'jql_search',
      mode: 'read',
      description: `Runs a JQL query and returns the matching issues in its order. Relay answers it from the issues it stores (fast, and offline too): fields, AND / OR / NOT, ORDER BY, currentUser(), now(), startOfDay(), startOfWeek(), openSprints()... When a clause is one only Jira knows (WAS, CHANGED, a field Relay doesn't keep, membersOf()), or nothing stored matches, it asks Jira, when the user allows Jira searches and it's online; offline the answer is \`partial\`, the stored issues that may match, with each clause it couldn't answer and why in \`unsupported\`. \`source\` says who answered; issues Jira returns are stored, so get_issue works on them.`,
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
        fromJira: z
          .boolean()
          .optional()
          .describe(
            "Ask Jira even when the stored copy can answer: for issues Relay doesn't store (another team's, older ones). Needs Jira searches allowed and a connection.",
          ),
      },
      run: ({ jql, limit, fromJira }) => jqlSearch(deps, jql, limit, fromJira),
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

    tool({
      name: 'list_comments',
      mode: 'read',
      description:
        "Stored comments across issues, newest first, each whole: the issue, who wrote it (`author`), who it @-mentions (`mentions`, never its writer), when, and its Markdown body. `author` and `mentions` are different questions: comments someone wrote are `author`; comments asking or naming them are `mentions`. Say which in the answer, and start each comment listed with its `byline` (who wrote it → whom it mentions, e.g. `Timotei Hasas → Trudy Turner`) before the issue and the text, so a comment opening with someone's @-mention isn't read as theirs. Narrow by epic (its issues and the epic itself), project and date; give at least one. `more` says when there were more than `limit`. Works offline, over the comments the app has stored (the user's lists and anything opened or fetched).",
      input: {
        author: z
          .string()
          .min(1)
          .optional()
          .describe('Who wrote it: a name or any word of it, or me.'),
        mentions: z
          .string()
          .min(1)
          .optional()
          .describe('Who it @-mentions: a name or any word of it, or me.'),
        epic: z
          .string()
          .min(1)
          .optional()
          .describe("An epic's key: comments on it and on its issues."),
        project: z.string().min(1).optional().describe('A project key.'),
        since: z
          .string()
          .optional()
          .describe('Written at or after this ISO 8601 date or date-time.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(LIST_COMMENTS_MAX)
          .optional()
          .describe(`At most this many (default ${LIST_COMMENTS_DEFAULT}).`),
      },
      run: ({ author, mentions, epic, project, since, limit }) => {
        if (!author && !mentions && !epic && !project && !since) {
          return fail(
            'Give at least one of author, mentions, epic, project or since.',
          );
        }
        let from: number | undefined;
        try {
          from = since ? dateTime(since) : undefined;
        } catch (error) {
          return fail(error instanceof Error ? error.message : String(error));
        }
        const { data, syncedAt } = read(deps, 'comments', {
          author,
          mentions,
          epic,
          project,
          since: from,
          limit: limit ?? LIST_COMMENTS_DEFAULT,
        });
        return ok({
          count: data.comments.length,
          more: data.more,
          comments: data.comments.map((comment) => ({
            issue: comment.issueKey,
            summary: comment.issueSummary,
            ...(comment.author ? { author: comment.author.name } : {}),
            mentions: comment.mentions.map((person) => person.name),
            byline: byline(comment),
            createdAt: new Date(comment.createdAt).toISOString(),
            body: comment.body,
          })),
          syncedAt,
        });
      },
    }),
  ];
}
