// Mail tools (docs/plans/email.md › The LLM boundary): threads and messages
// as `MailFacts` only (signals, due, keywords, references, the sender's
// domain, dates), never a mail's words. Off until the user allows them
// (`mcpMailFacts`), even with the server on.

import { z } from 'zod';
import type { McpToolDef } from '../types';
import { dateTime, fail, ok, read, tool, type McpToolDeps } from './shared';

const FACTS =
  'Facts only: no subject, body, sentence or sender name is ever given. Each `MailFacts` has `actionRequired`, `urgency` and `tone` (value and score 0–1), `due` and `dates` (YYYY-MM-DD, with time when said), `keywords`, `references` (kind, id such as an issue key, tier 1 certain to 3 possible) and `senderDomain`.';

export function mailTools(deps: McpToolDeps): McpToolDef[] {
  const available = {
    now: () => deps.stores.get('app.preferences').mcpMailFacts,
    off: 'Mail facts are off in Relay. The user can allow them in Settings › MCP & integrations (Share mail facts).',
  };

  return [
    tool({
      name: 'list_mail_threads',
      mode: 'read',
      available,
      description: `The mail conversations Relay reads, newest first: each thread's id, last message date (epoch ms), the issue and epic keys it is linked to, whether it still asks the user something, its nearest due day, and its latest message's MailFacts. ${FACTS} get_mail_facts gives every message of one thread. Works offline.`,
      input: {
        since: z
          .string()
          .optional()
          .describe(
            'Only threads with a message since this date (YYYY-MM-DD or ISO 8601).',
          ),
        issue: z
          .string()
          .min(1)
          .optional()
          .describe('Only threads linked to this issue or epic key.'),
        actionRequired: z
          .boolean()
          .optional()
          .describe('Only threads that still ask the user something.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('At most this many (default 50).'),
      },
      run: ({ since, issue, actionRequired, limit }) => {
        const { data, syncedAt } = read(deps, 'mailThreadFacts', {
          ...(since ? { since: dateTime(since) } : {}),
          ...(issue ? { issue } : {}),
          ...(actionRequired ? { actionRequired } : {}),
          ...(limit ? { limit } : {}),
        });
        return ok({ count: data.length, threads: data, syncedAt });
      },
    }),

    tool({
      name: 'get_mail_facts',
      mode: 'read',
      available,
      description: `One mail thread's analysed messages, oldest first, each with its date (epoch ms) and MailFacts. ${FACTS} Thread ids come from list_mail_threads.`,
      input: {
        threadId: z
          .string()
          .min(1)
          .describe('A thread id from list_mail_threads.'),
      },
      run: ({ threadId }) => {
        const { data, syncedAt } = read(deps, 'mailMessageFacts', { threadId });
        if (!data) {
          return fail(
            `No mail thread ${threadId}. Use list_mail_threads for the ids.`,
          );
        }
        return ok({ threadId, count: data.length, messages: data, syncedAt });
      },
    }),
  ];
}
