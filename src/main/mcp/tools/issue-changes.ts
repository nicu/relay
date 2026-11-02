// Status and assignee (docs/data-layer.md › Outbox): each resolves names
// against the issue's details, then runs the same mutation the app does: it
// changes the local rows at once and syncs to Jira in the background, offline
// too, through approval when "Ask before write tools" is on. `find_people`
// finds who to assign.

import { z } from 'zod';
import { parseDuration } from '../../../shared/calendar';
import type { MoveAsks } from '../../../shared/data/models';
import { byIdOrName, sameName } from '../../../shared/issue-choices';
import { moveMissing, type MoveInput } from '../../../shared/move';
import type { McpToolDef } from '../types';
import { details, me, now, unchanged, whoIs, write } from './issue-helpers';
import { issueKey, ok, tool, type McpToolDeps } from './shared';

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

export function issueChangeTools(deps: McpToolDeps): McpToolDef[] {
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
          syncedAt: now(deps),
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
          deps,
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
            const fresh = details(deps, upper);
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
              pending: fresh.pending.assignee,
            };
          },
        );
      },
    }),
  ];
}
