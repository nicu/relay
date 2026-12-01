// Reads of the app around the issues: Inbox, worklogs, notifications, sync,
// settings and approval requests. Like the issue reads, they answer from
// SQLite at once and every result carries `syncedAt`.

import { z } from 'zod';
import { isoDate, startOfWeek } from '../../../shared/calendar';
import { MCP_REQUEST_TTL } from '../../../shared/mcp';
import type { PreferenceKey } from '../../../shared/settings';
import type { McpToolDef } from '../types';
import { ERRORS_PAGE } from '../../../shared/errors';
import { now, online } from './issue-helpers';
import { ERROR_QUERIES } from '../../../shared/features/errors/operations';
import { ISSUE_QUERIES } from '../../../shared/features/issues/reads';
import {
  dateTime,
  fail,
  fieldsOf,
  isoDateTime,
  isJiraWrite,
  JIRA_SYNC,
  ok,
  read,
  tool,
  type McpToolDeps,
} from './shared';

/**
 * The preferences get_settings shows: what reading issues, worklogs and rules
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

export function appReadTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'get_inbox',
      effect: 'read',
      description:
        "The user's inbox, as the app shows it: `items` (what needs the user now, newest first), `snoozed`, and `clearedToday`. Each item has an `id` (`issue:ONE-12`, `rule:<ruleId>:<subject>`, `ask:…`) that the inbox_* tools take, its group, issue, headline event, the rule that put it there, and whether it's unread; `unread` counts those. `ruleNames` maps rule ids to names.",
      input: {},
      run: () => {
        const { data, syncedAt } = read(deps, 'inbox', {});
        return ok({ ...data, syncedAt });
      },
    }),

    tool({
      name: 'get_worklogs',
      effect: 'read',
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
        const monday = startOfWeek(week ?? isoDate(new Date(now(deps))));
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
      effect: 'read',
      description:
        'Desktop notifications the app has shown (or held for quiet hours), newest first, each with its title, body, issue and the rule behind it. Pages with `before` (the last id shown) while `more` is true.',
      input: fieldsOf(ISSUE_QUERIES.notifications, {
        limit: z
          .number()
          .int()
          .min(1)
          .max(1000)
          .optional()
          .describe('At most this many (default 200).'),
        before: z
          .number()
          .int()
          .optional()
          .describe(
            'The next page: the `id` of the last notification already read.',
          ),
      }),
      run: ({ limit, before }) => {
        const { data, syncedAt } = read(deps, 'notifications', {
          limit,
          ...(before === undefined ? {} : { before }),
        });
        return ok({
          count: data.items.length,
          notifications: data.items,
          more: data.more,
          syncedAt,
        });
      },
    }),

    tool({
      name: 'get_sync_status',
      effect: 'read',
      description:
        "Whether Jira is reachable, and each synced topic's state (`idle`, `syncing`, `error`, `offline`) with `lastSyncedAt` (epoch ms) and any error; `pausedUntil` (epoch ms) while Jira's rate limit pauses all of it. Use it to judge how fresh other results are, or why a refresh did nothing.",
      input: {},
      run: () =>
        ok({
          online: online(deps),
          pausedUntil: deps.sync.pausedUntil?.() ?? null,
          topics: deps.sync.status(),
          syncedAt: now(deps),
        }),
    }),

    tool({
      name: 'get_errors',
      effect: 'read',
      description:
        "The app's error log, as its Errors page shows it, newest first: changes Jira refused (`outbox`, with the change, its HTTP status and attempts), sync failures (`sync`, by topic), plugin failures and crashes, Assistant turns that failed, MCP tool calls that failed, and links refused (`outbound`). Each has `message` as Jira or the app said it, the issue `key` or `command` it was about, how many times it happened, and `resolution`: `succeeded` (tried again and it worked), `discarded`, `restarted`, `dismissed`, or null (still failing). Secrets are never stored. Use it to explain what went wrong. Pages with `before` (the last id shown) while `more` is true.",
      input: {
        ...fieldsOf(ERROR_QUERIES.errors, {
          source: 'Only errors from this source.',
          key: 'Only errors about this issue key, e.g. PAY-12.',
        }),
        // An ISO date-time, as epoch ms for the query.
        since: z
          // Epoch ms was its old form; still read for a release.
          .union([isoDateTime, z.number()])
          .optional()
          .describe(
            'Only errors that last happened at or after this, an ISO 8601 date-time (2026-10-12T09:00:00Z).',
          ),
        ...fieldsOf(ERROR_QUERIES.errors, {
          before: z
            .number()
            .int()
            .optional()
            .describe(
              'The next page: the `id` of the last error already read.',
            ),
          limit: z
            .number()
            .int()
            .min(1)
            .max(ERRORS_PAGE)
            .optional()
            .describe(`At most this many (default and most: ${ERRORS_PAGE}).`),
        }),
      },
      run: ({ key, since, ...rest }) => {
        const { data } = read(deps, 'errors', {
          ...rest,
          ...(since === undefined
            ? {}
            : { since: typeof since === 'number' ? since : dateTime(since) }),
          ...(key ? { key: key.trim().toUpperCase() } : {}),
        });
        // MCP's own shape: `entries`, as clients have it.
        const { items, ...page } = data;
        return ok({ entries: items, ...page, syncedAt: now(deps) });
      },
    }),

    tool({
      name: 'refresh',
      effect: 'read',
      description:
        "Asks the app to sync whatever of its lists, Inbox and this week's worklogs is older than the user's Sync every interval, and waits for it; what's newer stays cached, so calling it again does nothing more. Only the user's own Refresh in the app reads past the cache: if they expect something that just changed in Jira, ask them to refresh.",
      input: {},
      run: async () => {
        if (!online(deps)) {
          return fail(
            "Jira can't be reached right now; the local data is what the app last synced (see get_sync_status).",
          );
        }
        if (deps.sync.pausedUntil?.()) {
          return fail(
            "Jira is rate limiting Relay, so nothing syncs until it lifts; don't retry before get_sync_status's pausedUntil.",
          );
        }
        await deps.sync.refreshAll();
        return ok({
          message:
            'Refreshed what was due; the rest is inside the sync interval.',
          topics: deps.sync.status(),
          syncedAt: now(deps),
        });
      },
    }),

    tool({
      name: 'get_settings',
      effect: 'read',
      description:
        "The user's calendar and sync preferences: week start, time format, working hours, break, working days, days off, sync interval, how many days data is kept, whether rules run after sync, and what notifies. Read only: the user changes them in Settings; no tool can, but days off (set_days_off).",
      input: {},
      run: () => {
        const prefs = deps.stores.get('app.preferences');
        return ok({
          preferences: Object.fromEntries(
            SHOWN_PREFERENCES.map((key) => [key, prefs[key]]),
          ),
          syncedAt: now(deps),
        });
      },
    }),

    tool({
      name: 'get_request',
      effect: 'read',
      description:
        'The state of a write that waits for approval (the `requestId` a write tool returned with `status: "pending"`): `pending` while it waits in Relay\'s review ("N to review" at the foot of its sidebar), then `approved` (with its `result`, or an `error`), `denied` or `expired` (after 24 hours).',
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
          syncedAt: now(deps),
        });
      },
    }),
  ];
}
