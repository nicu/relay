// Draft issues: made, listed, published and discarded here. A draft shows in
// the app under a `D-…` (D-1, D-2) key and reaches Jira only when the user
// publishes it, so every client that reads may make one. Timesheet drafts are
// another thing: drafts.ts.

import { z } from 'zod';
import {
  quote,
  sameName,
  type GivenFieldValue,
} from '../../../shared/issue-choices';
import { isDraftIssueKey } from '../../../shared/new-issue';
import { runQuery } from '../../data/queries';
import type { McpToolDef } from '../types';
import { fieldsInput, setManyFields } from './issue-fields';
import { DRAFT_NOTE, me } from './issue-helpers';
import { ISSUE_MUTATIONS } from '../../../shared/features/issues/operations';
import {
  fieldsOf,
  ok,
  runLocal,
  tool,
  writeOrAsk,
  type McpToolDeps,
} from './shared';

const createIssueDraft = (deps: McpToolDeps) =>
  tool({
    name: 'create_issue_draft',
    calls: ['issueCreate', 'issueAssign'],
    // Less than what it calls: a new draft issue stays in Relay.
    effect: 'draft',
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
        .describe('Assign it to someone else: an account id from find_people.'),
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
      const type = types.find((t) => sameName(t.name, args.type));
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
        const accountId = args.assignee === 'me' ? me(deps).id : args.assignee;
        await runLocal(
          deps,
          { mutation: 'issueAssign', params: { key, accountId } },
          `Assign ${key}`,
        );
      }
      const fields = args.fields
        ? await setManyFields(
            deps,
            caller,
            key,
            args.fields as Record<string, GivenFieldValue>,
          )
        : undefined;
      return ok({
        key,
        status: 'draft',
        ...(fields ? { fields } : {}),
        note: DRAFT_NOTE,
      });
    },
  });

export function issueDraftTools(deps: McpToolDeps): McpToolDef[] {
  return [
    createIssueDraft(deps),

    tool({
      name: 'list_issue_drafts',
      effect: 'read',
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
      calls: ['issueDraftPublish'],
      description:
        'Publishes draft issues: each goes to Jira as a new issue with the fields set on it (its comments, files and status after), and gets its Jira key. May wait for approval.',
      input: fieldsOf(ISSUE_MUTATIONS.issueDraftPublish, {
        keys: z
          .array(z.string().min(1))
          .min(1)
          .max(20)
          .describe('Draft keys (D-1, D-2…), as list_issue_drafts gives them.'),
      }),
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
      calls: ['issueDraftDiscard'],
      description:
        'Discards draft issues and everything on them (the user can undo it). Only drafts: nothing in Jira changes.',
      input: fieldsOf(ISSUE_MUTATIONS.issueDraftDiscard, {
        keys: z
          .array(z.string().min(1))
          .min(1)
          .max(20)
          .describe('Draft keys (D-1, D-2…).'),
      }),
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
  ];
}
