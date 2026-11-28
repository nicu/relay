// Status and assignee (docs/data-layer.md › Outbox): each resolves names
// against the issue's details, then runs the same mutation the app does: it
// changes the local rows at once and syncs to Jira in the background, offline
// too, through approval when "Ask before write tools" is on. `find_people`
// finds who to assign.

import { z } from 'zod';
import { parseDuration } from '../../../shared/calendar';
import type { MoveOutcome } from '../../../shared/data/models';
import { byIdOrName, sameName } from '../../../shared/issue-choices';
import type { McpToolDef } from '../types';
import { details, me, now, unchanged, whoIs, write } from './issue-helpers';
import { ISSUE_MUTATIONS } from '../../../shared/features/issues/operations';
import { ISSUE_READ_COMMANDS } from '../../../shared/features/issues/reads';
import { fieldsOf, issueKey, ok, tool, type McpToolDeps } from './shared';

/** Time given with a move, in seconds; throws a sentence when unreadable. */
function seconds(time: string | undefined) {
  if (!time) return null;
  const parsed = parseDuration(time);
  if (!parsed) throw new Error(`Can't read the time ${time}.`);
  return parsed;
}

export function issueChangeTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'find_people',
      calls: ['people.search'],
      description:
        "People whose name contains `query`, with their account ids: those the app knows first (offline too), then Jira's user search when online. Use the id with assign_issue.",
      input: fieldsOf(ISSUE_READ_COMMANDS['people.search'], {
        query: z.string().min(1).describe('Part of a name.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe('At most this many (default 8).'),
      }),
      run: async ({ query, limit }) => {
        const people =
          (await deps.commands.run('people.search', { query, limit }, null)) ??
          [];
        return ok({
          count: people.length,
          people: people.map(({ id, name }) => ({ accountId: id, name })),
          syncedAt: now(deps),
        });
      },
    }),

    tool({
      name: 'transition_issue',
      calls: ['issues.move'],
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
        logFirst: z
          .boolean()
          .optional()
          .describe(
            'Log `time` as its own worklog before the move, for a screen with no time field (default: with the move).',
          ),
        approves: z
          .string()
          .optional()
          .describe(
            "The id of a rule's ask waiting in Inbox that this move does; it is resolved with it.",
          ),
      },
      run: async (
        { key, status, fields, time, logFirst, approves },
        caller,
      ) => {
        const issue = details(deps, key);
        const { key: upper } = issue.issue;
        if (
          issue.issue.status.id === status ||
          sameName(issue.issue.status.name, status)
        )
          return unchanged(`${upper} is already ${issue.issue.status.name}.`);
        const target = byIdOrName(issue.statusChoices, status);
        if (!target) {
          throw new Error(
            `${upper} can't move to “${status}” from ${issue.issue.status.name}. It can move to: ${issue.statusChoices.map((s) => s.name).join(', ') || 'nothing known yet'}.`,
          );
        }
        const logged = seconds(time);
        const worklog = logged
          ? { startedAt: now(deps), seconds: logged }
          : undefined;
        // The app's own move: it asks Jira what the screen wants, and
        // logs first, or with the move, as the window's dialog does.
        const result = await write(
          deps,
          caller,
          {
            tool: 'transition_issue',
            args: { key: upper, status },
            call: {
              command: 'issues.move',
              params: {
                key: upper,
                statusId: target.id,
                ...(fields ? { named: fields } : {}),
                ...(worklog && logFirst ? { logFirst: worklog } : {}),
                ...(worklog && !logFirst ? { worklog } : {}),
                ...(approves ? { approves } : {}),
              },
            },
            summary: `Move ${upper} to ${target.name}`,
          },
          () => {
            const fresh = details(deps, upper);
            return {
              key: upper,
              status: fresh.issue.status,
              pending: fresh.pendingFields.status,
            };
          },
        );
        if (!result.ok) return result;
        const { result: outcome, ...done } = result.data as {
          result?: MoveOutcome;
        };
        if (outcome?.state === 'gone') {
          throw new Error(
            `Jira's workflow no longer moves ${upper} to ${target.name}. Read its statusChoices again with get_issue.`,
          );
        }
        if (outcome?.state === 'asks') {
          throw new Error(
            `Moving ${upper} to ${target.name} needs ${outcome.missing.join(', ')}. Send them in \`fields\` and \`time\`.`,
          );
        }
        return ok(done);
      },
    }),

    tool({
      name: 'assign_issue',
      calls: ['issueAssign'],
      // Any caller on a draft; on others it needs write mode (in `write`).
      description:
        'Assigns an issue to someone (an account id from find_people, or "me"), or unassigns it (null). Changes the app at once and syncs to Jira in the background. May wait for approval; on a draft issue (D-1, D-2…) it just changes the draft.',
      input: {
        ...fieldsOf(ISSUE_MUTATIONS.issueAssign, { key: issueKey }),
        // "me" stands for the user's own id.
        accountId: z
          .string()
          .min(1)
          .nullable()
          .describe('An account id, "me", or null to unassign.'),
      },
      run: ({ key, accountId }, caller) => {
        const issue = details(deps, key);
        const { key: upper } = issue.issue;
        const account = accountId === 'me' ? me(deps).id : accountId;
        if ((issue.assignee?.id ?? null) === account) {
          return unchanged(
            account
              ? `${upper} is already assigned to ${issue.assignee?.name}.`
              : `${upper} is already unassigned.`,
          );
        }
        const who = account === null ? null : whoIs(deps, issue, account);
        return write(
          deps,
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
            const fresh = details(deps, upper);
            return {
              key: upper,
              assignee: fresh.assignee ?? null,
              pending: fresh.pendingFields.assignee,
            };
          },
        );
      },
    }),
  ];
}
