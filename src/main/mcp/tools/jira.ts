// Jira write tools (docs/data-layer.md › Outbox): status, assignee, fields,
// comments and worklogs. Each resolves names against the issue's details,
// then runs the same mutation the app does: it changes the local rows at once
// and syncs to Jira in the background, offline too. Every one goes through
// approval when "Ask before write tools" is on. `find_people` finds who to
// assign.

import { z } from 'zod';
import { formatDuration, parseDuration } from '../../../shared/calendar';
import type { IssueDetails } from '../../../shared/data/queries';
import type { EditableField } from '../../../shared/data/mutations';
import { isIssueKey } from '../../../shared/issue-key';
import { runQuery } from '../../data/queries';
import type { McpWriteCall } from '../../db/mcp-requests';
import type { McpCaller, McpToolDef } from '../types';
import {
  dateTime,
  issueKey,
  JIRA_SYNC,
  notStored,
  ok,
  tool,
  writeOrAsk,
  type McpToolDeps,
} from './shared';

const markdown = (what: string) =>
  z.string().min(1).describe(`${what}, as Markdown.`);

const commentId = z
  .string()
  .min(1)
  .describe('The comment id, as get_issue lists it.');
const worklogId = z
  .string()
  .min(1)
  .describe('The worklog id, as get_issue or get_worklogs lists it.');
const duration = z
  .string()
  .min(1)
  .describe('Time spent, Jira-style: "1h 30m", "45m", "2h", or "1:30".');
const startedAt = z
  .string()
  .describe(
    'When the work started, as an ISO 8601 date-time with offset (2026-10-12T09:00:00+02:00).',
  );

const FIELDS = [
  'summary',
  'description',
  'labels',
  'duedate',
  'priority',
  'points',
  'epic',
  'sprint',
  'startDate',
  'reporter',
  'fixVersions',
] as const satisfies readonly EditableField[];

/** `“first words…”` for a summary. */
const quote = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return `“${line.length > 60 ? `${line.slice(0, 59)}…` : line}”`;
};

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export function jiraTools(deps: McpToolDeps): McpToolDef[] {
  const now = () => (deps.now ?? Date.now)();

  /** The issue as stored, or a sentence on how to fetch it. */
  const details = (key: string): IssueDetails => {
    const upper = key.trim().toUpperCase();
    const found = runQuery(deps.queries, 'issueDetails', { key: upper }).data;
    if (!found) throw new Error(notStored(upper));
    return found;
  };

  /** The signed-in account, or a sentence saying to connect. */
  const me = () => {
    const connection = deps.stores.get('jira.connection');
    if (connection.status !== 'connected')
      throw new Error('Connect Relay to Jira first.');
    return connection.account;
  };

  /**
   * Runs (or asks for) a Jira write. Done, the result carries the local
   * outcome `after` reads (`local`), and that it syncs in the background.
   */
  const write = async (
    caller: McpCaller,
    input: { tool: string; args: unknown; call: McpWriteCall; summary: string },
    after: () => Record<string, unknown>,
  ) => {
    const result = await writeOrAsk(deps, caller, input);
    if (!result.ok || (result.data as { status?: string }).status !== 'done')
      return result;
    return ok({ ...(result.data as object), local: after(), jira: JIRA_SYNC });
  };

  const unchanged = (message: string) =>
    ok({ status: 'done', message: `Nothing to change: ${message}` });

  /** Someone the issue mentions (assignee, reporter, authors), by account id. */
  const nameOf = (issue: IssueDetails, accountId: string) =>
    [
      issue.assignee,
      issue.reporter,
      ...issue.comments.map((c) => c.author),
      ...issue.worklogs.map((w) => w.author),
    ].find((person) => person?.id === accountId)?.name ?? accountId;

  /** One of the user's own comments on the issue. */
  const ownComment = (issue: IssueDetails, id: string) => {
    const comment = issue.comments.find((c) => c.id === id);
    if (!comment) {
      throw new Error(
        `No comment ${id} on ${issue.issue.key}. get_issue lists its comments with their ids.`,
      );
    }
    if (comment.author?.id !== me().id)
      throw new Error('Only your own comments can be changed or deleted.');
    return comment;
  };

  /** One of the user's own worklogs on the issue. */
  const ownWorklog = (issue: IssueDetails, id: string) => {
    const worklog = issue.worklogs.find((w) => w.id === id);
    if (!worklog) {
      throw new Error(
        issue.detailsSyncedAt === null
          ? `${issue.issue.key}'s worklogs haven't been fetched yet; call get_issue on it first.`
          : `No worklog ${id} on ${issue.issue.key}. get_issue lists its worklogs with their ids.`,
      );
    }
    if (worklog.author?.id !== me().id)
      throw new Error('Only your own worklogs can be changed or deleted.');
    return worklog;
  };

  const seconds = (text: string) => {
    const parsed = parseDuration(text);
    if (parsed === null) {
      throw new Error(
        `“${text}” isn't a duration; use Jira's style, e.g. "1h 30m", "45m" or "2h".`,
      );
    }
    return parsed;
  };

  /** A field's value as the issue shows it now. */
  const fieldNow = (issue: IssueDetails, field: EditableField) => {
    switch (field) {
      case 'summary':
        return issue.issue.summary;
      case 'description':
        return issue.description;
      case 'labels':
        return issue.labels;
      case 'duedate':
        return issue.dueDate ?? null;
      case 'priority':
        return issue.priority ?? null;
      case 'points':
        return issue.points?.value ?? null;
      case 'epic':
        return issue.issue.epic ?? null;
      case 'sprint':
        return issue.sprint ?? null;
      case 'startDate':
        return issue.startDate ?? null;
      case 'reporter':
        return issue.reporter ?? null;
      case 'fixVersions':
        return issue.fixVersions;
    }
  };

  /** Priority, epic and sprint by name or id; the rest as given. */
  const fieldValue = (
    issue: IssueDetails,
    field: EditableField,
    value: string | string[] | number | null,
    sprints: { id: number; name: string }[] = [],
    versions: { id: string; name: string }[] = [],
  ) => {
    if (value === null || value === '') return null;
    if (field === 'fixVersions') {
      const wanted = (Array.isArray(value) ? value : String(value).split(','))
        .map((v) => String(v).trim())
        .filter(Boolean);
      const found = wanted.map((w) => {
        const version = versions.find((v) => v.id === w || same(v.name, w));
        if (!version)
          throw new Error(
            `No version “${w}” for ${issue.issue.key}. Its versions: ${versions.map((v) => v.name).join(', ') || 'none known'}.`,
          );
        return version;
      });
      return {
        value: found.map((v) => v.id),
        shown: found.map((v) => v.name).join(', ') || 'none',
      };
    }
    if (field === 'sprint') {
      const wanted = String(value).trim();
      const found = sprints.find(
        (s) => String(s.id) === wanted || same(s.name, wanted),
      );
      if (!found) {
        throw new Error(
          `No open sprint “${wanted}” for ${issue.issue.key}. Its sprints: ${sprints.map((s) => `${s.id} ${s.name}`).join(', ') || 'none known'}.`,
        );
      }
      return { value: found.id, shown: found.name };
    }
    if (field === 'priority') {
      const wanted = String(value);
      const found = issue.priorityChoices.find(
        (p) => p.id === wanted || same(p.name, wanted),
      );
      if (!found) {
        throw new Error(
          `No priority “${wanted}” on this site. The priorities: ${issue.priorityChoices.map((p) => p.name).join(', ') || 'none known yet'}.`,
        );
      }
      return { value: found.id, shown: found.name };
    }
    if (field === 'epic') {
      const wanted = String(value).trim();
      const found = issue.epicChoices.find(
        (e) => same(e.key, wanted) || same(e.summary, wanted),
      );
      if (found)
        return { value: found.key, shown: `${found.key} ${found.summary}` };
      if (isIssueKey(wanted.toUpperCase()))
        return { value: wanted.toUpperCase(), shown: wanted.toUpperCase() };
      throw new Error(
        `No epic “${wanted}” for ${issue.issue.key}. Its epics: ${issue.epicChoices.map((e) => `${e.key} ${e.summary}`).join(', ') || 'none known'}; or give an epic's key.`,
      );
    }
    if (field === 'points' && typeof value === 'string') {
      const points = Number(value);
      if (!Number.isFinite(points))
        throw new Error('Story points are a number, 0 or more.');
      return { value: points, shown: String(points) };
    }
    return {
      value,
      shown: Array.isArray(value)
        ? value.join(', ')
        : field === 'description'
          ? quote(String(value))
          : String(value),
    };
  };

  const FIELD_NAMES: Record<EditableField, string> = {
    summary: 'title',
    description: 'description',
    labels: 'labels',
    duedate: 'due date',
    priority: 'priority',
    points: 'story points',
    epic: 'epic',
    sprint: 'sprint',
    startDate: 'start date',
    reporter: 'reporter',
    fixVersions: 'fix versions',
  };

  return [
    tool({
      name: 'find_people',
      mode: 'read',
      description:
        "People whose name contains `query`, with their account ids: those the app knows first (offline too), then Jira's user search when online. Use the id with assign_issue.",
      input: {
        query: z.string().min(1).describe('Part of a name.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe('At most this many (default 8).'),
      },
      run: async ({ query, limit }) => {
        const people =
          (await deps.commands.run('people.search', { query, limit }, null)) ??
          [];
        return ok({
          count: people.length,
          people: people.map(({ id, name }) => ({ accountId: id, name })),
          syncedAt: now(),
        });
      },
    }),

    tool({
      name: 'transition_issue',
      mode: 'write',
      description:
        "Moves an issue to a status, by name or id: one of the issue's `statusChoices` from get_issue (where its workflow leads). Changes the app at once and syncs to Jira in the background; Jira may still refuse a move its workflow doesn't allow. May wait for approval.",
      input: {
        key: issueKey,
        status: z.string().min(1).describe('The status name or id.'),
      },
      run: ({ key, status }, caller) => {
        const issue = details(key);
        const { key: upper } = issue.issue;
        if (
          issue.issue.status.id === status ||
          same(issue.issue.status.name, status)
        )
          return unchanged(`${upper} is already ${issue.issue.status.name}.`);
        const target = issue.statusChoices.find(
          (s) => s.id === status || same(s.name, status),
        );
        if (!target) {
          throw new Error(
            `${upper} can't move to “${status}” from ${issue.issue.status.name}. It can move to: ${issue.statusChoices.map((s) => s.name).join(', ') || 'nothing known yet'}.`,
          );
        }
        return write(
          caller,
          {
            tool: 'transition_issue',
            args: { key: upper, status },
            call: {
              mutation: 'issueTransition',
              params: { key: upper, statusId: target.id },
            },
            summary: `Move ${upper} to ${target.name}`,
          },
          () => {
            const fresh = details(upper);
            return {
              key: upper,
              status: fresh.issue.status,
              pending: fresh.pending.status,
            };
          },
        );
      },
    }),

    tool({
      name: 'assign_issue',
      mode: 'write',
      description:
        'Assigns an issue to someone (an account id from find_people, or "me"), or unassigns it (null). Changes the app at once and syncs to Jira in the background. May wait for approval.',
      input: {
        key: issueKey,
        accountId: z
          .string()
          .min(1)
          .nullable()
          .describe('An account id, "me", or null to unassign.'),
      },
      run: ({ key, accountId }, caller) => {
        const issue = details(key);
        const { key: upper } = issue.issue;
        const account = accountId === 'me' ? me().id : accountId;
        if ((issue.assignee?.id ?? null) === account) {
          return unchanged(
            account
              ? `${upper} is already assigned to ${issue.assignee?.name}.`
              : `${upper} is already unassigned.`,
          );
        }
        const who =
          account === null
            ? null
            : account === me().id
              ? 'me'
              : nameOf(issue, account);
        return write(
          caller,
          {
            tool: 'assign_issue',
            args: { key: upper, accountId },
            call: {
              mutation: 'issueAssign',
              params: { key: upper, accountId: account },
            },
            summary: who ? `Assign ${upper} to ${who}` : `Unassign ${upper}`,
          },
          () => {
            const fresh = details(upper);
            return {
              key: upper,
              assignee: fresh.assignee ?? null,
              pending: fresh.pending.assignee,
            };
          },
        );
      },
    }),

    tool({
      name: 'set_field',
      mode: 'write',
      description:
        "Changes one field of an issue: `summary` (the title), `description` (Markdown), `labels` (a list, or one string split on spaces and commas), `duedate` (YYYY-MM-DD), `priority` (name or id, from get_issue's `priorityChoices`), `points` (story points, a number), `epic` (key or name, from `epicChoices`) or `sprint` (an open sprint's name or id; null: the backlog), `startDate` (YYYY-MM-DD), `reporter` (an account id, from find_people) or `fixVersions` (a list of the project's version names or ids; replaces them). null clears it (not the title). Changes the app at once and syncs to Jira in the background. May wait for approval.",
      input: {
        key: issueKey,
        field: z.enum(FIELDS).describe('Which field.'),
        value: z
          .union([z.string(), z.array(z.string()), z.number(), z.null()])
          .describe('The new value, or null to clear it.'),
      },
      run: async ({ key, field, value }, caller) => {
        const issue = details(key);
        const { key: upper } = issue.issue;
        const sprints =
          field === 'sprint' && value !== null
            ? ((
                await deps.commands.run(
                  'issues.sprintChoices',
                  { key: upper },
                  null,
                )
              )?.sprints ?? [])
            : [];
        const versions =
          field === 'fixVersions' && value !== null
            ? ((
                await deps.commands.run(
                  'issues.versionChoices',
                  { key: upper },
                  null,
                )
              )?.versions ?? [])
            : [];
        const resolved = fieldValue(issue, field, value, sprints, versions);
        const name = FIELD_NAMES[field];
        return write(
          caller,
          {
            tool: 'set_field',
            args: { key: upper, field, value },
            call: {
              mutation: 'issueSetField',
              params: { key: upper, field, value: resolved?.value ?? null },
            },
            summary: resolved
              ? `Set the ${name} of ${upper} to ${resolved.shown}`
              : `Clear the ${name} of ${upper}`,
          },
          () => {
            const fresh = details(upper);
            return {
              key: upper,
              field,
              value: fieldNow(fresh, field),
              pending: fresh.pending.fields[field],
            };
          },
        );
      },
    }),

    tool({
      name: 'add_comment',
      mode: 'write',
      description:
        'Comments on an issue as the user. Shows in the app at once and syncs to Jira in the background. May wait for approval.',
      input: { key: issueKey, body: markdown('The comment') },
      run: ({ key, body }, caller) => {
        const issue = details(key);
        const { key: upper } = issue.issue;
        const before = new Set(issue.comments.map((c) => c.id));
        return write(
          caller,
          {
            tool: 'add_comment',
            args: { key: upper, body },
            call: { mutation: 'issueCommentAdd', params: { key: upper, body } },
            summary: `Comment on ${upper}: ${quote(body)}`,
          },
          () => ({
            key: upper,
            comment: details(upper).comments.find((c) => !before.has(c.id)),
          }),
        );
      },
    }),

    tool({
      name: 'edit_comment',
      mode: 'write',
      description:
        "Replaces the text of one of the user's own comments. Changes the app at once and syncs to Jira in the background. May wait for approval.",
      input: {
        key: issueKey,
        id: commentId,
        body: markdown('The new text'),
      },
      run: ({ key, id, body }, caller) => {
        const issue = details(key);
        const { key: upper } = issue.issue;
        ownComment(issue, id);
        return write(
          caller,
          {
            tool: 'edit_comment',
            args: { key: upper, id, body },
            call: {
              mutation: 'issueCommentEdit',
              params: { key: upper, id, body },
            },
            summary: `Edit your comment on ${upper} to ${quote(body)}`,
          },
          () => ({
            key: upper,
            comment: details(upper).comments.find((c) => c.id === id),
          }),
        );
      },
    }),

    tool({
      name: 'delete_comment',
      mode: 'write',
      description:
        "Deletes one of the user's own comments. Gone from the app at once; deleted in Jira in the background. May wait for approval.",
      input: { key: issueKey, id: commentId },
      run: ({ key, id }, caller) => {
        const issue = details(key);
        const { key: upper } = issue.issue;
        const comment = ownComment(issue, id);
        return write(
          caller,
          {
            tool: 'delete_comment',
            args: { key: upper, id },
            call: {
              mutation: 'issueCommentDelete',
              params: { key: upper, id },
            },
            summary: `Delete your comment on ${upper}: ${quote(comment.body)}`,
          },
          () => ({ key: upper, id }),
        );
      },
    }),

    tool({
      name: 'log_work',
      mode: 'write',
      description:
        "Logs time on an issue as the user (1 minute to 24 hours), starting now unless `startedAt` says when. Shows in the app (the Timesheet, the issue's worklogs) at once and syncs to Jira in the background. May wait for approval.",
      input: {
        key: issueKey,
        duration,
        startedAt: startedAt.optional(),
        comment: z.string().optional().describe('What the time was spent on.'),
      },
      run: ({ key, duration: spent, startedAt: start, comment }, caller) => {
        const issue = details(key);
        const { key: upper } = issue.issue;
        const params = {
          key: upper,
          startedAt: start ? dateTime(start) : now(),
          seconds: seconds(spent),
          ...(comment ? { comment } : {}),
        };
        const before = new Set(issue.worklogs.map((w) => w.id));
        return write(
          caller,
          {
            tool: 'log_work',
            args: { key: upper, duration: spent, startedAt: start, comment },
            call: { mutation: 'worklogAdd', params },
            summary: `Log ${formatDuration(params.seconds)} on ${upper}`,
          },
          () => ({
            key: upper,
            worklog: details(upper).worklogs.find((w) => !before.has(w.id)) ?? {
              startedAt: params.startedAt,
              seconds: params.seconds,
              comment: params.comment,
            },
          }),
        );
      },
    }),

    tool({
      name: 'edit_worklog',
      mode: 'write',
      description:
        "Changes one of the user's own worklogs: its duration, start or comment (what isn't given stays). Changes the app at once and syncs to Jira in the background. May wait for approval.",
      input: {
        key: issueKey.describe("The worklog's issue key, e.g. ONE-12."),
        id: worklogId,
        duration: duration.optional(),
        startedAt: startedAt.optional(),
        comment: z
          .string()
          .optional()
          .describe('The new comment; an empty string removes it.'),
      },
      run: (
        { key, id, duration: spent, startedAt: start, comment },
        caller,
      ) => {
        const issue = details(key);
        const { key: upper } = issue.issue;
        const worklog = ownWorklog(issue, id);
        if (spent === undefined && start === undefined && comment === undefined)
          throw new Error(
            'Give a `duration`, `startedAt` or `comment` to change.',
          );
        const params = {
          id,
          startedAt: start ? dateTime(start) : worklog.startedAt,
          seconds: spent ? seconds(spent) : worklog.seconds,
          comment: comment ?? worklog.comment,
        };
        return write(
          caller,
          {
            tool: 'edit_worklog',
            args: {
              key: upper,
              id,
              duration: spent,
              startedAt: start,
              comment,
            },
            call: { mutation: 'worklogEdit', params },
            summary: `Change your ${formatDuration(worklog.seconds)} worklog on ${upper}${params.seconds !== worklog.seconds ? ` to ${formatDuration(params.seconds)}` : ''}`,
          },
          () => ({
            key: upper,
            worklog: details(upper).worklogs.find((w) => w.id === id),
          }),
        );
      },
    }),

    tool({
      name: 'delete_worklog',
      mode: 'write',
      description:
        "Deletes one of the user's own worklogs. Gone from the app at once; deleted in Jira in the background. May wait for approval.",
      input: {
        key: issueKey.describe("The worklog's issue key, e.g. ONE-12."),
        id: worklogId,
      },
      run: ({ key, id }, caller) => {
        const issue = details(key);
        const { key: upper } = issue.issue;
        const worklog = ownWorklog(issue, id);
        return write(
          caller,
          {
            tool: 'delete_worklog',
            args: { key: upper, id },
            call: { mutation: 'worklogDelete', params: { id } },
            summary: `Delete your ${formatDuration(worklog.seconds)} worklog on ${upper}`,
          },
          () => ({ key: upper, id }),
        );
      },
    }),
  ];
}
