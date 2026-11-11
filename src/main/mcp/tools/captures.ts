// Captures (docs/plans/capture.md): fragments of emails and chats the user
// chose to send to Relay. Read only here: what the user captured, as plain
// text, with what Relay read from it and its context, in the shape a skill
// takes (`CaptureContext`), so an agent can turn one into tickets, a bug
// report or decisions, and propose them as issue drafts or comments.

import { z } from 'zod';
import { captureContext } from '../../../shared/capture';
import { CAPTURES_PAGE } from '../../data/capture-queries';
import type { McpToolDef } from '../types';
import { ok, read, tool, type McpToolDeps } from './shared';

export function captureTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'capture_list',
      mode: 'read',
      description:
        "Fragments of emails and Teams / Slack conversations the user captured into Relay (selected in another app and sent with the capture shortcut, pasted or dropped), newest first: each one's `id`, title, `source` (`email`, `chat`, `other`), who wrote it, when it was captured, the issue it's linked to and the issue keys its text names, and its first words. capture_get reads one in full. Only what the user chose is here: Relay reads no mailbox or chat.",
      input: {
        issueKey: z
          .string()
          .optional()
          .describe('Only captures linked to this issue, e.g. PAY-12.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(CAPTURES_PAGE)
          .optional()
          .describe(`At most this many (default and most: ${CAPTURES_PAGE}).`),
      },
      run: ({ issueKey, limit }) => {
        const { data } = read(deps, 'captures', {
          ...(issueKey ? { issueKey: issueKey.trim().toUpperCase() } : {}),
          ...(limit ? { limit } : {}),
        });
        return ok({ count: data.length, captures: data });
      },
    }),

    tool({
      name: 'capture_get',
      mode: 'read',
      description:
        'One capture in full, as plain text: its `text`, `meta` (an email\'s from, to, subject and date; a chat\'s speakers and their lines), the issue keys it names, its context (linked issue, epic, project), an `attribution` line ("From Email · Ana Pop · 4 Nov") and `prompt`, the same as one short block to reason over. To act on it, propose issue drafts (create_issue_draft) or comments (add_comment) quoting it.',
      input: {
        id: z.string().min(1).describe('The capture id from capture_list.'),
      },
      run: ({ id }) => {
        const { data } = read(deps, 'capture', { id: id.trim() });
        if (!data) throw new Error(`No capture ${id}: it was deleted.`);
        return ok({ ...captureContext(data), actions: data.actions });
      },
    }),
  ];
}
