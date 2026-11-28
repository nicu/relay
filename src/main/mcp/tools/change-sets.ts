// Change sets (docs/plans/change-sets.md): a client proposes Jira changes
// for the user to review in Relay instead of making them. Nothing is
// written until the user applies them there, so text the client read
// (an email, a chat) can at most produce visible proposals.

import { z } from 'zod';
import { CHANGE_FIELDS } from '../../../shared/change-sets/model';
import type { McpToolDef } from '../types';
import { REVIEW_COMMANDS } from '../../../shared/features/review/operations';
import { fieldsOf, ok, tool, type McpToolDeps } from './shared';

const op = z
  .object({
    kind: z
      .enum([
        'createIssue',
        'comment',
        'setField',
        'link',
        'addDecision',
        'attachCapture',
      ])
      .describe('What it does.'),
    issueKey: z
      .string()
      .optional()
      .describe(
        'comment, setField, link, attachCapture: the issue it changes (PAY-12); addDecision: the issue it was decided on (its epic keeps it).',
      ),
    projectKey: z
      .string()
      .optional()
      .describe('createIssue: the project the draft goes in.'),
    type: z
      .string()
      .optional()
      .describe(
        'createIssue: the issue type (Task, Bug, Story); link: the link type (Blocks, Relates).',
      ),
    summary: z.string().optional().describe('createIssue: the title.'),
    description: z
      .string()
      .optional()
      .describe('createIssue: the description, Markdown.'),
    epicKey: z.string().optional().describe('createIssue: its epic.'),
    body: z.string().optional().describe('comment: its words, Markdown.'),
    field: z
      .enum(CHANGE_FIELDS as [string, ...string[]])
      .optional()
      .describe('setField: which field; status moves the issue.'),
    value: z
      .union([z.string(), z.array(z.string()), z.number(), z.null()])
      .optional()
      .describe('setField: the new value (a day as YYYY-MM-DD; null clears).'),
    otherKey: z.string().optional().describe('link: the other issue.'),
    text: z
      .string()
      .optional()
      .describe('addDecision: what was decided, in a sentence.'),
    commentId: z
      .string()
      .optional()
      .describe('addDecision: the comment it was decided in, when known.'),
    captureId: z
      .string()
      .optional()
      .describe(
        'attachCapture: the capture’s id (browser_screenshot, browser_record_stop or browser_video_stop return it).',
      ),
    label: z
      .string()
      .optional()
      .describe('attachCapture: what it shows, in a few words.'),
    quote: z
      .string()
      .optional()
      .describe('The words of sourceText that justify it, copied exactly.'),
    why: z.string().optional().describe('Why, in a sentence.'),
  })
  .passthrough();

export function changeSetTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'propose_changes',
      effect: 'draft',
      description:
        "Proposes Jira changes for the user to review in Relay instead of making them: new issues (as drafts), comments, field changes (status, fix versions, due date, labels, priority…), links and decisions (kept in an epic's decision record in Relay, never Jira), each with the words of sourceText that justify it. They wait in Relay's review as one change set (the sidebar shows `N to review`; never in Inbox); the user opens it, ticks, edits and applies them (one undo step) or dismisses them, and nothing is written before. Use it for changes drawn from text you were given (an email, a chat, meeting notes). Issues must be stored in Relay; what can't be proposed comes back in `rejected` with why.",
      input: fieldsOf(REVIEW_COMMANDS['changes.propose'], {
        ops: z.array(op).min(1).max(50).describe('The changes, in order.'),
        sourceText: z
          .string()
          .max(100_000)
          .optional()
          .describe(
            'The text they come from, so the review can show each quote in it.',
          ),
      }),
      run: async (args, caller) => {
        const result = await deps.commands.run(
          'changes.propose',
          {
            source: { kind: 'mcp', label: caller.client.label },
            ops: args.ops,
            ...(args.sourceText ? { sourceText: args.sourceText } : {}),
            scope: 'known',
          },
          null,
        );
        if (!result?.id) {
          return ok({
            status: 'nothing',
            rejected: result?.rejected ?? [],
            note: 'No change could be proposed: see why for each in `rejected`.',
          });
        }
        return ok({
          status: 'pending',
          id: result.id,
          count: result.count,
          ops: result.ops,
          rejected: result.rejected,
          note: "Waiting in Relay's review (the title bar's `N to review`) for the user; nothing is written until they apply it.",
        });
      },
    }),
  ];
}
