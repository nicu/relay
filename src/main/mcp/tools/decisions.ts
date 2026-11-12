// An epic's decision record (docs/plans/decision-record.md): what was
// decided, when, by whom and where. Kept in Relay only and never sent to
// Jira, so recording one is `local`: every client that reads may, and it
// runs at once (an MCP write is never on the undo stack).

import { z } from 'zod';
import type { Person } from '../../../shared/data/models';
import {
  decisionEpicOf,
  newDecisionId,
  type Decision,
  type DecisionSource,
} from '../../../shared/decisions';
import type { McpToolDef } from '../types';
import { me } from './issue-helpers';
import {
  dateTime,
  notStored,
  ok,
  read,
  runLocal,
  tool,
  type McpToolDeps,
} from './shared';

const upper = (key: string) => key.trim().toUpperCase();

/** The epic an issue key stands for: itself when an epic, else its epic. */
function epicOf(deps: McpToolDeps, key: string): string {
  const issue = read(deps, 'issueFields', { key }).data?.issue;
  if (!issue) throw new Error(notStored(key));
  const epic = decisionEpicOf(issue);
  if (!epic) {
    throw new Error(`${key} is in no epic: a decision is kept on an epic.`);
  }
  return epic;
}

/** A decision as a tool shows it: ISO dates, its source by key and id. */
const shown = (decision: Decision) => ({
  id: decision.id,
  epicKey: decision.epicKey,
  text: decision.text,
  decidedAt: new Date(decision.decidedAt).toISOString(),
  decidedBy: decision.decidedBy
    ? { accountId: decision.decidedBy.id, name: decision.decidedBy.name }
    : null,
  source: decision.source,
  recordedAt: new Date(decision.createdAt).toISOString(),
});

/** Someone by account id (`me` for the signed-in user), as the app has seen them. */
function personOf(deps: McpToolDeps, accountId: string): Person {
  if (accountId === 'me') return me(deps);
  const person = read(deps, 'person', { id: accountId }).data;
  if (!person) {
    throw new Error(
      `No one with account id ${accountId} is stored; find_people gives account ids.`,
    );
  }
  return person;
}

export function decisionTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'decisions_list',
      mode: 'read',
      description:
        "An epic's decision record, newest first: what was decided, when, by whom, and where (a comment on an issue, an issue). It answers why something is as it is when descriptions were edited since. Kept in Relay only, never in Jira. Give the epic's key, or any issue's key for its epic's record.",
      input: {
        epicKey: z
          .string()
          .min(1)
          .describe("The epic's key (PAY-760), or an issue in it."),
      },
      run: ({ epicKey }) => {
        const key = upper(epicKey);
        const epic = epicOf(deps, key);
        const { data } = read(deps, 'decisions', { epicKey: epic });
        return ok({ epicKey: epic, decisions: data.map(shown) });
      },
    }),
    tool({
      name: 'decisions_add',
      mode: 'local',
      description:
        "Records a decision in an epic's decision record: one sentence of what was decided, with where it was made (an issue, and the comment's id when it was a comment: get_comments lists them), so its date and who decided default to that comment's. Kept in Relay only, never sent to Jira; the user sees it in the epic's rail and can edit or remove it. Give the issue it was decided on (its epic keeps it), or the epic's key alone.",
      input: {
        text: z
          .string()
          .min(1)
          .max(2_000)
          .describe('What was decided, in a sentence or two.'),
        issueKey: z
          .string()
          .optional()
          .describe('The issue it was decided on (PAY-12): its source.'),
        commentId: z
          .string()
          .optional()
          .describe('The comment on issueKey it was decided in.'),
        epicKey: z
          .string()
          .optional()
          .describe("The epic's key, when no issue is its source."),
        decidedAt: z
          .string()
          .optional()
          .describe(
            "When, ISO 8601 (2026-11-03 or 2026-11-03T14:00:00Z); default the comment's time, else now.",
          ),
        decidedBy: z
          .string()
          .optional()
          .describe(
            "Who decided: an account id from find_people, or `me`; default the comment's author.",
          ),
      },
      run: async (args) => {
        const issueKey = args.issueKey ? upper(args.issueKey) : undefined;
        if (!issueKey && !args.epicKey) {
          throw new Error('Give the issue it was decided on, or the epic.');
        }
        if (args.commentId && !issueKey) {
          throw new Error('A comment is named with the issue it is on.');
        }
        const epicKey = issueKey
          ? epicOf(deps, issueKey)
          : epicOf(deps, upper(args.epicKey ?? ''));
        if (args.commentId && issueKey) {
          const comments =
            read(deps, 'issueDetails', { key: issueKey }).data?.comments ?? [];
          if (!comments.some((one) => one.id === args.commentId)) {
            throw new Error(
              `${issueKey} has no stored comment ${args.commentId}; get_comments lists them.`,
            );
          }
        }
        const source: DecisionSource | null = issueKey
          ? args.commentId
            ? { kind: 'comment', issueKey, commentId: args.commentId }
            : { kind: 'issue', issueKey }
          : null;
        const id = newDecisionId();
        await runLocal(
          deps,
          {
            mutation: 'decisionAdd',
            params: {
              id,
              epicKey,
              text: args.text,
              source,
              ...(args.decidedAt
                ? { decidedAt: dateTime(args.decidedAt) }
                : {}),
              ...(args.decidedBy
                ? { decidedBy: personOf(deps, args.decidedBy) }
                : {}),
            },
          },
          `Record a decision on ${epicKey}`,
        );
        const kept = read(deps, 'decisions', { epicKey }).data.find(
          (one) => one.id === id,
        );
        return ok({
          status: 'done',
          decision: kept ? shown(kept) : { id, epicKey },
          note: "Kept in Relay's decision record for the epic, not in Jira.",
        });
      },
    }),
  ];
}
