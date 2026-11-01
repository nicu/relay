// Jira write tools (docs/data-layer.md › Outbox): status, assignee, fields,
// comments, issue links and worklogs. Each resolves names against the issue's details,
// then runs the same mutation the app does: it changes the local rows at once
// and syncs to Jira in the background, offline too. Every one goes through
// approval when "Ask before write tools" is on. `find_people` finds who to
// assign. On a draft issue (`D-…` (D-1, D-2)), set_field, assign_issue and
// add_comment run at once for any caller, read-only too: nothing of a
// draft reaches Jira until the user publishes it. Drafts are made, listed,
// published and discarded with the issue draft tools below.

import { z } from 'zod';
import { formatDuration, parseDuration } from '../../../shared/calendar';
import type { IssueDetails } from '../../../shared/data/queries';
import type { EditableField } from '../../../shared/data/mutations';
import { isIssueKey } from '../../../shared/issue-key';
import { isDraftIssueKey } from '../../../shared/new-issue';
import { otherSide, relationChoices } from '../../../shared/issue-relations';
import { runQuery } from '../../data/queries';
import type { McpWriteCall } from '../../db/mcp-requests';
import type { McpCaller, McpToolDef, McpToolResult } from '../types';
import {
  dateTime,
  fail,
  issueKey,
  JIRA_SYNC,
  notStored,
  ok,
  runLocal,
  tool,
  writeOrAsk,
  type McpToolDeps,
} from './shared';
import type { MoveAsks } from '../../../shared/data/models';
import { moveMissing, type MoveInput } from '../../../shared/move';

/** A client's answers, as a move's screen named its fields. */
function moveInput(
  asks: MoveAsks | null,
  fields: Record<string, string | string[]> = {},
  time?: string,
): MoveInput {
  const seconds = time ? parseDuration(time) : null;
  if (time && !seconds) throw new Error(`Can't read the time ${time}.`);
  const answers = (asks?.fields ?? []).flatMap((field) => {
    const value = fields[field.id] ?? fields[field.name];
    return value === undefined
      ? []
      : [{ id: field.id, kind: field.kind, value }];
  });
  return {
    ...(answers.length ? { fields: answers } : {}),
    ...(seconds ? { worklog: { startedAt: Date.now(), seconds } } : {}),
  };
}

/** What a draft's tools say about it. */
const DRAFT_NOTE =
  'A draft: only in the app until the user publishes it (publish_issue_drafts asks them).';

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

/** A field's new value, as set_field and set_fields take it. */
const fieldInput = z
  .union([z.string(), z.array(z.string()), z.number(), z.null()])
  .describe('The new value, or null to clear it.');

/** Several fields at once: by name, each with its value. */
const fieldsInput = z
  .record(z.string(), fieldInput)
  .describe(
    'Fields by name (as set_field takes them, rich-text ones by name too) and their values: {"priority": "High", "labels": ["api"], "points": 3, "Testing instructions": "1. …"}.',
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
    // A draft's changes stay here until it's published: no approval.
    const params = input.call.params as { key?: unknown };
    if (typeof params.key === 'string' && isDraftIssueKey(params.key)) {
      await runLocal(deps, input.call, input.summary);
      return ok({ status: 'done', local: after(), draft: DRAFT_NOTE });
    }
    const result = await writeOrAsk(deps, caller, input);
    if (!result.ok || (result.data as { status?: string }).status !== 'done')
      return result;
    return ok({ ...(result.data as object), local: after(), jira: JIRA_SYNC });
  };

  /**
   * A rich-text custom field (Testing instructions), by its name or id: the
   * issue's own edit screen's, else the site's (a draft has no screen yet).
   */
  const setRichField = (
    caller: McpCaller,
    key: string,
    asked: string,
    value: unknown,
  ) => {
    const own = runQuery(deps.queries, 'issueRichFields', { key }).data;
    const site = runQuery(deps.queries, 'richTextFields', {}).data;
    const field = [...own, ...site].find(
      (f) => f.id === asked || same(f.name, asked),
    );
    if (!field) {
      throw new Error(
        `No field "${asked}". It takes ${FIELDS.join(', ')}${site.length ? `, or a rich-text field: ${site.map((f) => f.name).join(', ')}` : ''}.`,
      );
    }
    if (value !== null && typeof value !== 'string') {
      throw new Error(`${field.name} takes Markdown text, or null.`);
    }
    const text = value === null || !value.trim() ? null : value;
    return write(
      caller,
      {
        tool: 'set_field',
        args: { key, field: asked, value },
        call: {
          mutation: 'issueSetField',
          params: { key, field: field.id, value: text },
        },
        summary: text
          ? `Set the ${field.name} of ${key}: ${quote(text)}`
          : `Clear the ${field.name} of ${key}`,
      },
      () => ({ key, field: field.name, value: text }),
    );
  };

  /**
   * One field of an issue, as set_field takes it (a built-in field or a
   * rich-text one by name): set_field, set_fields, create_issue_draft.
   */
  const setOneField = async (
    caller: McpCaller,
    key: string,
    asked: string,
    value: string | string[] | number | null,
  ): Promise<McpToolResult> => {
    const issue = details(key);
    const { key: upper } = issue.issue;
    if (!(FIELDS as readonly string[]).includes(asked)) {
      return setRichField(caller, upper, asked, value);
    }
    const field = asked as (typeof FIELDS)[number];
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
  };

  /** Several fields of one issue, in order; each one's outcome. */
  const setManyFields = async (
    caller: McpCaller,
    key: string,
    fields: Record<string, string | string[] | number | null>,
  ) => {
    const results: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(fields)) {
      const result = await setOneField(caller, key, field, value).catch(
        (error: unknown) =>
          fail(error instanceof Error ? error.message : String(error)),
      );
      results[field] = result.ok ? result.data : { error: result.error };
    }
    return results;
  };

  const unchanged = (message: string) =>
    ok({ status: 'done', message: `Nothing to change: ${message}` });

  /**
   * Someone by account id: as the issue mentions them (assignee, reporter,
   * authors), else as the app has seen them, else the id.
   */
  const nameOf = (issue: IssueDetails, accountId: string) =>
    [
      issue.assignee,
      issue.reporter,
      ...issue.comments.map((c) => c.author),
      ...issue.worklogs.map((w) => w.author),
    ].find((person) => person?.id === accountId)?.name ??
    runQuery(deps.queries, 'person', { id: accountId }).data?.name ??
    accountId;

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
    if (field === 'reporter') {
      const id = String(value).trim();
      return { value: id, shown: id === me().id ? 'me' : nameOf(issue, id) };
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
      name: 'create_issue_draft',
      mode: 'local',
      description:
        "Makes a draft issue: shown in the app (My work's Drafts) under a `D-…` (D-1, D-2) key, nothing sent to Jira until the user publishes it, so any agent may make one, read-only too. Give the project's key, the issue type's name (Task, Bug, Story…; the project's own), a title, and optionally a description (Markdown), an epic's key, who it's for, and its other fields at once (`fields`, as set_fields takes them): one call makes a whole draft. Change it later with set_fields, assign_issue and add_comment on the key it returns (no approval on drafts). Suggest several drafts from a conversation by calling it once each.",
      input: {
        project: z.string().min(1).describe("The project's key, e.g. PAY."),
        type: z
          .string()
          .min(1)
          .describe('The issue type, by name: Task, Bug, Story…'),
        summary: z.string().min(1).describe('The title.'),
        description: z
          .string()
          .optional()
          .describe('The description, as Markdown.'),
        epic: z
          .string()
          .optional()
          .describe("The epic's key it goes in, e.g. PAY-760."),
        assignToMe: z
          .boolean()
          .optional()
          .describe('Assign it to the user (default: unassigned).'),
        assignee: z
          .string()
          .optional()
          .describe(
            'Assign it to someone else: an account id from find_people.',
          ),
        fields: fieldsInput
          .optional()
          .describe(
            'Its other fields at once, as set_fields takes them: {"priority": "High", "labels": ["api"], "Testing instructions": "…"}.',
          ),
      },
      run: async (args, caller) => {
        const projectKey = args.project.trim().toUpperCase();
        const options = await deps.commands.run(
          'issues.createOptions',
          { projectKey },
          null,
        );
        const types = options?.types ?? [];
        const type = types.find((t) => same(t.name, args.type));
        if (!type) {
          throw new Error(
            types.length
              ? `${projectKey} has no type "${args.type}"; it has ${types.map((t) => t.name).join(', ')}.`
              : `No issue types known for ${projectKey}; is the project key right?`,
          );
        }
        const key = await deps.commands.run(
          'issues.newDraftKey',
          undefined,
          null,
        );
        if (!key) throw new Error('Relay gave no key for the draft.');
        await runLocal(
          deps,
          {
            mutation: 'issueCreate',
            params: {
              key,
              projectKey,
              type: { id: type.id, name: type.name },
              summary: args.summary,
              description: args.description ?? null,
              assignToMe: args.assignToMe ?? false,
              epicKey: args.epic?.trim().toUpperCase() || null,
            },
          },
          `Draft ${type.name} in ${projectKey}: ${quote(args.summary)}`,
        );
        if (args.assignee && !args.assignToMe) {
          const accountId = args.assignee === 'me' ? me().id : args.assignee;
          await runLocal(
            deps,
            { mutation: 'issueAssign', params: { key, accountId } },
            `Assign ${key}`,
          );
        }
        const fields = args.fields
          ? await setManyFields(
              caller,
              key,
              args.fields as Record<string, string | string[] | number | null>,
            )
          : undefined;
        return ok({
          key,
          status: 'draft',
          ...(fields ? { fields } : {}),
          note: DRAFT_NOTE,
        });
      },
    }),

    tool({
      name: 'list_issue_drafts',
      mode: 'read',
      description:
        "The draft issues the app holds (made in the app or by agents, not in Jira yet), newest last: each one's `D-…` (D-1, D-2) key, type, title, assignee and epic. get_issue reads one in full.",
      input: {},
      run: () => {
        const { data } = runQuery(deps.queries, 'issueList', {
          view: 'drafts',
        });
        return ok({ count: data.length, drafts: data });
      },
    }),

    tool({
      name: 'publish_issue_drafts',
      mode: 'write',
      description:
        'Publishes draft issues: each goes to Jira as a new issue with the fields set on it (its comments, files and status after), and gets its Jira key. May wait for approval.',
      input: {
        keys: z
          .array(z.string().min(1))
          .min(1)
          .max(20)
          .describe('Draft keys (D-1, D-2…), as list_issue_drafts gives them.'),
      },
      run: (args, caller) => {
        const keys = args.keys.map((k) => k.trim().toUpperCase());
        const bad = keys.filter((k) => !isDraftIssueKey(k));
        if (bad.length) throw new Error(`Not drafts: ${bad.join(', ')}.`);
        return writeOrAsk(deps, caller, {
          tool: 'publish_issue_drafts',
          args: { keys },
          call: { mutation: 'issueDraftPublish', params: { keys } },
          summary: `Publish ${keys.length === 1 ? 'a draft issue' : `${keys.length} draft issues`} to Jira`,
        });
      },
    }),

    tool({
      name: 'discard_issue_drafts',
      mode: 'local',
      description:
        'Discards draft issues and everything on them (the user can undo it). Only drafts: nothing in Jira changes.',
      input: {
        keys: z
          .array(z.string().min(1))
          .min(1)
          .max(20)
          .describe('Draft keys (D-1, D-2…).'),
      },
      run: async (args) => {
        const keys = args.keys
          .map((k) => k.trim().toUpperCase())
          .filter(isDraftIssueKey);
        if (keys.length === 0) throw new Error('No draft keys given.');
        await runLocal(
          deps,
          { mutation: 'issueDraftDiscard', params: { keys } },
          `Discard ${keys.length === 1 ? 'a draft issue' : `${keys.length} draft issues`}`,
        );
        return ok({ status: 'done', discarded: keys });
      },
    }),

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
        fields: z
          .record(z.string(), z.union([z.string(), z.array(z.string())]))
          .optional()
          .describe(
            "What the move's screen requires, by field name or id. A move that needs more says what.",
          ),
        time: z
          .string()
          .optional()
          .describe('Time to log with the move, like 1h 30m.'),
      },
      run: async ({ key, status, fields, time }, caller) => {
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
        const read = await deps.commands.run(
          'issues.moveAsks',
          { key: upper, statusId: target.id },
          null,
        );
        if (read?.state === 'gone') {
          throw new Error(
            `Jira's workflow no longer moves ${upper} to ${target.name}. Read its statusChoices again with get_issue.`,
          );
        }
        const given = moveInput(read?.asks ?? null, fields, time);
        const wants = read?.asks ? moveMissing(read.asks, given) : [];
        if (wants.length > 0) {
          throw new Error(
            `Moving ${upper} to ${target.name} needs ${wants.join(', ')}. Send them in \`fields\` and \`time\`.`,
          );
        }
        return write(
          caller,
          {
            tool: 'transition_issue',
            args: { key: upper, status },
            call: {
              mutation: 'issueTransition',
              params: { key: upper, statusId: target.id, ...given },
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
      // Any caller on a draft; on others it needs write mode (in `write`).
      mode: 'local',
      description:
        'Assigns an issue to someone (an account id from find_people, or "me"), or unassigns it (null). Changes the app at once and syncs to Jira in the background. May wait for approval; on a draft issue (D-1, D-2…) it just changes the draft.',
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
      // Any caller on a draft; on others it needs write mode (in `write`).
      mode: 'local',
      description:
        "Changes one field of an issue: `summary` (the title), `description` (Markdown), `labels` (a list, or one string split on spaces and commas), `duedate` (YYYY-MM-DD), `priority` (name or id, from get_issue's `priorityChoices`), `points` (story points, a number), `epic` (key or name, from `epicChoices`) or `sprint` (an open sprint's name or id; null: the backlog), `startDate` (YYYY-MM-DD), `reporter` (an account id, from find_people) or `fixVersions` (a list of the project's version names or ids; replaces them); or a rich-text field by its name or id (Testing instructions, Acceptance criteria: Markdown). null clears it (not the title). Changes the app at once and syncs to Jira in the background. May wait for approval; on a draft issue (D-1, D-2…) it just changes the draft, so fill a draft's fields with it.",
      input: {
        key: issueKey,
        field: z
          .string()
          .min(1)
          .describe(
            `Which field: ${FIELDS.join(', ')}, or a rich-text field's name or id.`,
          ),
        value: fieldInput,
      },
      run: ({ key, field, value }, caller) =>
        setOneField(caller, key, field, value),
    }),

    tool({
      name: 'set_fields',
      // As set_field: any caller on a draft; others need write mode.
      mode: 'local',
      description:
        "Changes several fields of one issue in one call, each as set_field takes it (title, description, labels, priority, points, epic, sprint, dates, reporter, fix versions, rich-text fields by name). Prefer it to several set_field calls. Returns each field's outcome; one that can't be set doesn't stop the others. On a draft issue (D-1, D-2…) they just change the draft; on others each may wait for approval.",
      input: { key: issueKey, fields: fieldsInput },
      run: async ({ key, fields }, caller) => {
        const upper = details(key).issue.key;
        return ok({
          key: upper,
          fields: await setManyFields(
            caller,
            upper,
            fields as Record<string, string | string[] | number | null>,
          ),
        });
      },
    }),

    tool({
      name: 'add_comment',
      // Any caller on a draft; on others it needs write mode (in `write`).
      mode: 'local',
      description:
        'Comments on an issue as the user. Shows in the app at once and syncs to Jira in the background. May wait for approval; on a draft issue (D-1, D-2…) it waits with the draft and is posted after it is created.',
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
      name: 'link_issues',
      // Any caller when a draft is on either side; else write mode (in `write`).
      mode: 'local',
      description:
        'Links two issues: `relation` is how `key` relates to `other`, one of the site\'s ("Blocked by", "Blocks", "Relates to", "Duplicates"…; get_issue\'s `related` lists an issue\'s links). Shows in the app (both issues\' Related) at once and syncs to Jira in the background. May wait for approval; with a draft on either side (D-1, D-2…) it waits with the draft and is linked once both are in Jira.',
      input: {
        key: issueKey,
        other: issueKey.describe('The other issue, e.g. ONE-14.'),
        relation: z
          .string()
          .min(1)
          .describe('How `key` relates to `other`: "Blocked by", "Blocks"…'),
      },
      run: ({ key, other, relation }, caller) => {
        const issue = details(key);
        const { key: upper } = issue.issue;
        const otherKey = details(other).issue.key;
        const choices = relationChoices(issue.linkTypes);
        const choice = choices.find((one) => same(one.label, relation));
        if (!choice) {
          return fail(
            `No relation “${relation}” on this site. The relations: ${choices.map((one) => one.label).join(', ')}.`,
          );
        }
        // Kept with the draft when the other side is one.
        const draftSide = !isDraftIssueKey(upper) && isDraftIssueKey(otherKey);
        const params = draftSide
          ? {
              key: otherKey,
              otherKey: upper,
              type: choice.type.name,
              side: otherSide(choice.side),
            }
          : { key: upper, otherKey, type: choice.type.name, side: choice.side };
        return write(
          caller,
          {
            tool: 'link_issues',
            args: { key: upper, other: otherKey, relation },
            call: { mutation: 'issueRelationAdd', params },
            summary: `Link ${upper}: ${choice.label} ${otherKey}`,
          },
          () => ({ key: upper, related: details(upper).related }),
        );
      },
    }),

    tool({
      name: 'unlink_issues',
      mode: 'local',
      description:
        "Removes an issue link: `id` is the link's `linkId` in get_issue's `related` (the parent and subtasks aren't links). Gone from both issues in the app at once; removed in Jira in the background. May wait for approval; on a draft it runs at once.",
      input: {
        key: issueKey,
        id: z
          .string()
          .min(1)
          .describe("The link's id: `linkId` in get_issue's `related`."),
      },
      run: ({ key, id }, caller) => {
        const issue = details(key);
        const { key: upper } = issue.issue;
        const link = issue.related.find((item) => item.linkId === id);
        if (!link)
          return fail(`${upper} has no link ${id}. get_issue lists its links.`);
        return write(
          caller,
          {
            tool: 'unlink_issues',
            args: { key: upper, id },
            call: {
              mutation: 'issueRelationRemove',
              params: { key: upper, otherKey: link.key, id },
            },
            summary: `Remove link from ${upper}: ${link.relation} ${link.key}`,
          },
          () => ({ key: upper, related: details(upper).related }),
        );
      },
    }),

    tool({
      name: 'add_link',
      mode: 'write',
      description:
        "Adds a web link to an issue's Links, in Relay only: it doesn't reach Jira. May wait for approval.",
      input: {
        key: issueKey,
        url: z.string().url().describe('The address (http or https).'),
        title: z.string().optional().describe('What to call it.'),
      },
      run: ({ key, url, title }, caller) => {
        const { key: upper } = details(key).issue;
        if (!/^https?:/i.test(url))
          throw new Error('Only http and https links.');
        return write(
          caller,
          {
            tool: 'add_link',
            args: { key: upper, url, title },
            call: {
              mutation: 'issueLinkAdd',
              params: { key: upper, url, title },
            },
            summary: `Add a link to ${upper}`,
          },
          () => ({ key: upper, links: details(upper).links }),
        );
      },
    }),
    tool({
      name: 'remove_link',
      mode: 'write',
      description:
        "Removes a web link added in Relay, by its `id` in get_issue's `links` (`local:…`). Links from Jira or found in the text stay. May wait for approval.",
      input: { key: issueKey, id: z.string().min(1).describe('The link id.') },
      run: ({ key, id }, caller) => {
        const { key: upper } = details(key).issue;
        if (!id.startsWith('local:')) {
          throw new Error(
            'Only links added in Relay (`local:…`) can be removed.',
          );
        }
        return write(
          caller,
          {
            tool: 'remove_link',
            args: { key: upper, id },
            call: { mutation: 'issueLinkRemove', params: { key: upper, id } },
            summary: `Remove a link from ${upper}`,
          },
          () => ({ key: upper, links: details(upper).links }),
        );
      },
    }),
    tool({
      name: 'remove_attachment',
      mode: 'write',
      description: `Removes a file from an issue, by its \`id\` in get_issue's attachments. May wait for approval. ${JIRA_SYNC}`,
      input: { key: issueKey, id: z.string().min(1).describe('The file id.') },
      run: ({ key, id }, caller) => {
        const issue = details(key);
        const { key: upper } = issue.issue;
        const file = issue.attachments.find((item) => item.id === id);
        if (!file) throw new Error(`${upper} has no file ${id}.`);
        return write(
          caller,
          {
            tool: 'remove_attachment',
            args: { key: upper, id },
            call: {
              mutation: 'issueAttachmentRemove',
              params: { key: upper, id },
            },
            summary: `Remove ${file.filename} from ${upper}`,
          },
          () => ({ key: upper, attachments: details(upper).attachments }),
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
