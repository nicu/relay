// The query registry as a model reads it (docs/plans/email.md › The LLM
// boundary): what the MCP tools and the Assistant get instead of
// `Queries`. No model ever reads a mail, so the queries that carry a
// mail's words (its subject, sender, text, evidence) are not in it, and
// Inbox and notifications lose theirs; mail reaches a model only as
// `MailFacts`, through `mailThreadFacts` and `mailMessageFacts`
// (mail-facts.ts).

import type { InboxItem } from '../../shared/data/inbox';
import { isMessageRule } from '../../shared/rules/model';
import type { MailQueryName, Queries } from './queries';

/** Every query whose result holds a mail's words: left out, each named. */
const MAIL_TEXT: Record<MailQueryName, true> = {
  mailThreads: true,
  mailThread: true,
  mailIntakePreview: true,
  issueMailThreads: true,
};

export type ModelQueryName = Exclude<keyof Queries, MailQueryName>;
export type ModelQueries = Pick<Queries, ModelQueryName>;

/** A mail item keeps its thread id, whether it asks, its due day and keys. */
const withoutMailWords = (item: InboxItem): InboxItem =>
  withoutProposalWords(
    item.mail
      ? {
          ...item,
          mail: {
            threadId: item.mail.threadId,
            messageId: item.mail.messageId,
            asks: item.mail.asks,
            ...(item.mail.due ? { due: item.mail.due } : {}),
            keys: item.mail.keys,
            subject: '',
            evidence: [],
          },
        }
      : item,
  );

/**
 * A proposal's ask is made of the mail's words (its subject, main ideas
 * and sender): it keeps its kind, thread, the issue it changes and target.
 */
const withoutProposalWords = (item: InboxItem): InboxItem => {
  const proposal = item.ask?.proposal;
  if (!item.ask || !proposal) return item;
  const { text: _text, ...rest } = proposal;
  return {
    ...item,
    ask: {
      ...item.ask,
      text: `Proposes ${proposal.kind}${proposal.key ? ` on ${proposal.key}` : ''}`,
      proposal: { ...rest, subject: '' },
    },
  };
};

export function modelQueries(queries: Queries): ModelQueries {
  const kept = Object.fromEntries(
    Object.entries(queries).filter(([name]) => !(name in MAIL_TEXT)),
  ) as ModelQueries;
  return {
    ...kept,
    inbox: (params) => {
      const { data, syncedAt } = queries.inbox(params);
      return {
        data: {
          ...data,
          items: data.items.map(withoutMailWords),
          snoozed: data.snoozed.map(withoutMailWords),
          // A mail item's line names its sender.
          clearedToday: data.clearedToday.map((item) =>
            item.id.startsWith('mail:') ? { ...item, text: '' } : item,
          ),
        },
        syncedAt,
      };
    },
    // A message rule's notification is the mail's subject and sender; one
    // whose rule is gone and names no issue may have been one.
    notifications: (params) => {
      const { data, syncedAt } = queries.notifications(params);
      const rules = new Map(
        queries
          .rules({})
          .data.rules.map((entry) => [entry.rule.id, entry.rule] as const),
      );
      return {
        data: data.filter((entry) => {
          const rule = entry.ruleId ? rules.get(entry.ruleId) : undefined;
          if (rule) return !isMessageRule(rule);
          return !!(entry.issueKey || entry.eventId);
        }),
        syncedAt,
      };
    },
  };
}
