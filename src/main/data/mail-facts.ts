// Mail as a model may see it (docs/plans/email.md › The LLM boundary): the
// one place that turns stored mail into what the Assistant and MCP read.
// Every value goes through `toFacts` or is an id, a date or a linked key;
// no subject, sender, sentence or evidence leaves here. mcp/ and
// assistant/ get `ModelQueries` (model-queries.ts), which hold these two
// and none of the mail queries that carry text.

import { toFacts } from '../../shared/analysis';
import {
  addressDomain,
  type MailLink,
  type MailMessage,
  type MailMessageFacts,
  type MailThreadFacts,
  type MailThreadSummary,
} from '../../shared/mail';
import type { MailRepository } from '../db/mail';
import type { Queries } from './queries';

/** `mailThreadFacts` lists this many unless asked for fewer. */
const THREADS_MAX = 50;

export type MailFactsQueryName = 'mailThreadFacts' | 'mailMessageFacts';
export type MailFactsQueries = Pick<Queries, MailFactsQueryName>;

/** A link that keeps a thread with an issue: made or confirmed, to an issue or epic. */
const linksIssue = (link: MailLink) =>
  (link.state === 'auto' || link.state === 'confirmed') &&
  (link.targetKind === 'issue' || link.targetKind === 'epic');

/** It still asks the user something: an open action they haven't answered. */
const asks = (thread: MailThreadSummary) =>
  thread.openAction !== null && thread.answeredAt === null;

const factsOf = (message: MailMessage) =>
  message.analysis
    ? toFacts(
        message.analysis,
        message.from
          ? { senderDomain: addressDomain(message.from.address) }
          : {},
      )
    : null;

export function createMailFactsQueries(deps: {
  mail: MailRepository;
}): MailFactsQueries {
  const { mail } = deps;
  return {
    mailThreadFacts: ({ since, issue, actionRequired, limit }) => {
      const account = mail.account();
      if (!account) return { data: [], syncedAt: null };
      const key = issue?.trim().toUpperCase();
      const threads = (
        key ? mail.issueThreads(account.id, key) : mail.listThreads(account.id)
      )
        .filter(
          (thread) =>
            (since === undefined || thread.lastAt >= since) &&
            (!actionRequired || asks(thread)) &&
            (!key ||
              thread.links.some(
                (link) => linksIssue(link) && link.targetId === key,
              )),
        )
        .slice(0, Math.max(1, Math.min(limit ?? THREADS_MAX, THREADS_MAX)));
      const data = threads.map((thread): MailThreadFacts => {
        const messages = mail.threadDetail(thread.id)?.messages ?? [];
        const latest = messages.findLast((message) => message.analysis);
        return {
          threadId: thread.id,
          lastAt: thread.lastAt,
          issues: [
            ...new Set(
              thread.links.filter(linksIssue).map((link) => link.targetId),
            ),
          ],
          actionRequired: asks(thread),
          ...(thread.due ? { due: thread.due } : {}),
          latest: latest ? factsOf(latest) : null,
        };
      });
      return { data, syncedAt: null };
    },
    mailMessageFacts: ({ threadId }) => {
      const thread = mail.threadDetail(threadId);
      return {
        data: thread
          ? thread.messages.flatMap((message): MailMessageFacts[] => {
              const facts = factsOf(message);
              return facts ? [{ date: message.date, facts }] : [];
            })
          : null,
        syncedAt: null,
      };
    },
  };
}
