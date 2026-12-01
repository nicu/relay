// Worklog tools: time logged as the user, and their own worklogs changed.
// Durations read as Jira writes them; a start defaults to now.

import { z } from 'zod';
import { parseDuration } from '../../../shared/calendar';
import type { IssueDetails } from '../../../shared/data/queries';
import type { McpToolDef } from '../types';
import { details, me, now, write } from './issue-helpers';
import { WORKLOG_MUTATIONS } from '../../../shared/features/worklogs/operations';
import {
  dateTime,
  fieldsOf,
  issueKey,
  madeByRun,
  ok,
  tool,
  type McpToolDeps,
} from './shared';
import { formatDuration } from '../../../shared/format';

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

/** One of the user's own worklogs on the issue. */
function ownWorklog(deps: McpToolDeps, issue: IssueDetails, id: string) {
  const worklog = issue.worklogs.find((w) => w.id === id);
  if (!worklog) {
    throw new Error(
      issue.detailsSyncedAt === null
        ? `${issue.issue.key}'s worklogs haven't been fetched yet; call get_issue on it first.`
        : `No worklog ${id} on ${issue.issue.key}. get_issue lists its worklogs with their ids.`,
    );
  }
  if (worklog.author?.id !== me(deps).id)
    throw new Error('Only your own worklogs can be changed or deleted.');
  return worklog;
}

function seconds(text: string) {
  const parsed = parseDuration(text);
  if (parsed === null) {
    throw new Error(
      `“${text}” isn't a duration; use Jira's style, e.g. "1h 30m", "45m" or "2h".`,
    );
  }
  return parsed;
}

export function worklogTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'add_worklog',
      calls: ['worklogAdd'],
      description:
        "Logs time on an issue as the user (1 minute to 24 hours), starting now unless `startedAt` says when. Shows in the app (the Timesheet, the issue's worklogs) at once and syncs to Jira in the background. May wait for approval.",
      input: {
        ...fieldsOf(WORKLOG_MUTATIONS.worklogAdd, { key: issueKey }),
        // Text, as seconds and epoch ms for the mutation.
        duration,
        startedAt: startedAt
          .optional()
          .describe(
            'When the work started, ISO 8601 with offset (2026-10-12T09:00:00+02:00); default now.',
          ),
        ...fieldsOf(WORKLOG_MUTATIONS.worklogAdd, {
          comment: 'What the time was spent on.',
        }),
      },
      run: ({ key, duration: spent, startedAt: start, comment }, caller) => {
        const issue = details(deps, key);
        const { key: upper } = issue.issue;
        const params = {
          key: upper,
          startedAt: start ? dateTime(start) : now(deps),
          seconds: seconds(spent),
          ...(comment ? { comment } : {}),
        };
        const before = new Set(issue.worklogs.map((w) => w.id));
        return write(
          deps,
          caller,
          {
            tool: 'add_worklog',
            args: { key: upper, duration: spent, startedAt: start, comment },
            call: { mutation: 'worklogAdd', params },
            summary: `Log ${formatDuration(params.seconds)} on ${upper}`,
          },
          () => ({
            key: upper,
            worklog: details(deps, upper).worklogs.find(
              (w) => !before.has(w.id),
            ) ?? {
              startedAt: params.startedAt,
              seconds: params.seconds,
              comment: params.comment,
            },
          }),
          (local) => {
            const made = local.worklog as { id?: string } | undefined;
            return made?.id ? `worklog:${made.id}` : undefined;
          },
        );
      },
    }),

    tool({
      name: 'edit_worklog',
      calls: ['worklogEdit'],
      description:
        "Changes one of the user's own worklogs: its duration, start or comment (what isn't given stays). Changes the app at once and syncs to Jira in the background. May wait for approval.",
      input: {
        key: issueKey.describe("The worklog's issue key, e.g. ONE-12."),
        ...fieldsOf(WORKLOG_MUTATIONS.worklogEdit, { id: worklogId }),
        // Text, as seconds and epoch ms for the mutation.
        duration: duration
          .optional()
          .describe('The new time spent, Jira-style: "1h 30m"; default kept.'),
        startedAt: startedAt
          .optional()
          .describe('When the work started, ISO 8601; default kept.'),
        ...fieldsOf(WORKLOG_MUTATIONS.worklogEdit, {
          comment: 'The new comment; an empty string removes it.',
        }),
      },
      run: (
        { key, id, duration: spent, startedAt: start, comment },
        caller,
      ) => {
        const issue = details(deps, key);
        const { key: upper } = issue.issue;
        const worklog = ownWorklog(deps, issue, id);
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
          deps,
          caller,
          {
            ownedByRun: madeByRun(
              deps,
              caller,
              `worklog:${id}`,
              worklog.pending,
            ),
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
            worklog: details(deps, upper).worklogs.find((w) => w.id === id),
          }),
        );
      },
    }),

    tool({
      name: 'delete_worklog',
      calls: ['worklogDelete'],
      description:
        "Deletes one of the user's own worklogs. Gone from the app at once; deleted in Jira in the background. May wait for approval.",
      input: {
        key: issueKey.describe("The worklog's issue key, e.g. ONE-12."),
        ...fieldsOf(WORKLOG_MUTATIONS.worklogDelete, { id: worklogId }),
      },
      run: ({ key, id }, caller) => {
        const issue = details(deps, key);
        const { key: upper } = issue.issue;
        const worklog = ownWorklog(deps, issue, id);
        return write(
          deps,
          caller,
          {
            ownedByRun: madeByRun(
              deps,
              caller,
              `worklog:${id}`,
              worklog.pending,
            ),
            tool: 'delete_worklog',
            args: { key: upper, id },
            call: { mutation: 'worklogDelete', params: { id } },
            summary: `Delete your ${formatDuration(worklog.seconds)} worklog on ${upper}`,
          },
          () => ({ key: upper, id }),
        );
      },
    }),
    tool({
      name: 'set_days_off',
      calls: ['calendar.addDaysOff', 'calendar.removeDaysOff'],
      description:
        "Marks days as the user's days off, or makes them working days again (`off: false`), from `start` to `end` (both counted; one day without `end`), as Settings › Schedule › Days off and the Timesheet's day menu do. A day off has no hours on the Timesheet, timesheet drafts skip it, and the rules and the handover count it. Days the user's calendar feed takes out aren't changed here. Kept in Relay only.",
      input: {
        start: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .describe('The first day, YYYY-MM-DD.'),
        end: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe('The last day, YYYY-MM-DD; `start` by default.'),
        off: z
          .boolean()
          .optional()
          .describe('false makes them working days again (default true).'),
      },
      run: async ({ start, end, off = true }) => {
        await deps.commands.run(
          off ? 'calendar.addDaysOff' : 'calendar.removeDaysOff',
          { start, end: end ?? start },
          null,
        );
        return ok({ daysOff: deps.stores.get('app.preferences').daysOff });
      },
    }),
  ];
}
