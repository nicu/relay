// Timesheet draft tools (docs/plans/activity.md › Timesheet generation):
// read, generate and discard run directly (local only); accepting logs time
// in Jira, so it goes through approval when that's on, like log_work.

import { z } from 'zod';
import { addMonths, isoDate, startOfMonth } from '../../../shared/calendar';
import type { McpToolDef } from '../types';
import { ok, read, runNow, tool, writeOrAsk, type McpToolDeps } from './shared';

/** Ids per call, as for Inbox's triage. */
const MAX_IDS = 50;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a date as YYYY-MM-DD');

const range = {
  from: day
    .optional()
    .describe('First day, as YYYY-MM-DD (default: the 1st of this month).'),
  to: day
    .optional()
    .describe(
      'The day after the last, as YYYY-MM-DD (default: a month after `from`).',
    ),
};

const ids = z
  .array(z.string().min(1))
  .min(1)
  .max(MAX_IDS)
  .describe(
    `Draft ids, as get_timesheet_drafts returns them (\`draft-…\`); at most ${MAX_IDS}.`,
  );

export function draftTools(deps: McpToolDeps): McpToolDef[] {
  const now = () => (deps.now ?? Date.now)();
  /** The range asked for, this month by default. */
  const span = (args: { from?: string; to?: string }) => {
    const from = args.from ?? startOfMonth(isoDate(new Date(now())));
    return { from, to: args.to ?? addMonths(from, 1) };
  };
  const drafts = (params: { from: string; to: string }) => {
    const { data } = read(deps, 'worklogDrafts', params);
    return {
      ...params,
      totalSeconds: data.reduce((sum, d) => sum + d.seconds, 0),
      drafts: data.map((d) => ({
        id: d.id,
        key: d.issueKey,
        summary: d.issueSummary,
        startedAt: new Date(d.startedAt).toISOString(),
        seconds: d.seconds,
        carried: d.carried,
        reason: d.reason,
        signals: d.evidence.length,
      })),
    };
  };

  return [
    tool({
      name: 'get_timesheet_drafts',
      mode: 'read',
      description:
        "The user's timesheet drafts in a range (this month by default), by start: worklogs the app proposes from their activity (commits, comments, status moves), not logged yet. Each has its issue, start, seconds and why it's there.",
      input: range,
      run: (args) => ok(drafts(span(args))),
    }),

    tool({
      name: 'generate_timesheet_drafts',
      mode: 'write',
      description:
        "Makes timesheet drafts from the user's activity for the working days in a range (this month by default; days to come left out), replacing the drafts there: each day filled to its working hours less what's logged. Local only: nothing reaches Jira until drafts are accepted. Returns the drafts.",
      input: range,
      run: async (args, caller) => {
        const params = span(args);
        await runNow(
          deps,
          caller,
          { mutation: 'worklogDraftsGenerate', params },
          `make timesheet drafts from ${params.from} to ${params.to}`,
        );
        return ok(drafts(params));
      },
    }),

    tool({
      name: 'accept_timesheet_drafts',
      mode: 'write',
      description:
        'Logs timesheet drafts as worklogs (they sync to Jira in the background) and drops them. May wait for approval.',
      input: { ids },
      run: (args, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'accept_timesheet_drafts',
          args,
          call: { mutation: 'worklogDraftsAccept', params: { ids: args.ids } },
          summary: `Log ${args.ids.length} timesheet ${args.ids.length === 1 ? 'draft' : 'drafts'}`,
        }),
    }),

    tool({
      name: 'discard_timesheet_drafts',
      mode: 'write',
      description:
        'Drops timesheet drafts without logging them. Local only; generating again may make them again.',
      input: { ids },
      run: async (args, caller) =>
        ok(
          await runNow(
            deps,
            caller,
            { mutation: 'worklogDraftsDiscard', params: { ids: args.ids } },
            `discard ${args.ids.length} timesheet ${args.ids.length === 1 ? 'draft' : 'drafts'}`,
          ),
        ),
    }),
  ];
}
