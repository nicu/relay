// Mail's reads (docs/plans/email.md): threads, one thread's messages as
// text, an issue's Conversations, and an intake rule's dry run, from the
// mail tables (0033_mail.sql). Local only, so `syncedAt` is null.

import type { MailIntakePreview } from '../../shared/mail';
import { normalizeRule } from '../../shared/rules/normalize';
import { isMailRule } from '../../shared/rules/model';
import type { MailRepository } from '../db/mail';
import type { RulesRepository } from '../db/rules';
import { envelopeFacts } from '../rules/facts';
import { previewIntake } from '../rules/intake';
import type { MailQueryName, Queries } from './queries';

/** What an intake rule's Preview reads back. */
export const PREVIEW_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;
/** The Preview lists this many of its picks. */
const EXAMPLES = 20;

export type MailQueries = Pick<Queries, MailQueryName>;

export function createMailQueries(deps: {
  mail: MailRepository;
  rules: RulesRepository;
}): MailQueries {
  const { mail, rules } = deps;
  return {
    mailThreads: () => {
      const account = mail.account();
      return {
        data: account ? mail.listThreads(account.id) : [],
        syncedAt: null,
      };
    },
    mailThread: ({ id }) => ({ data: mail.threadDetail(id), syncedAt: null }),
    mailIntakePreview: ({ rule }) => ({
      data: intakePreview(mail, rules, rule),
      syncedAt: null,
    }),
    issueMailThreads: ({ key }) => {
      const account = mail.account();
      return {
        data: account ? mail.issueThreads(account.id, key) : [],
        syncedAt: null,
      };
    },
  };
}

function intakePreview(
  mail: MailRepository,
  rules: RulesRepository,
  raw: unknown,
): MailIntakePreview {
  const none = { picks: 0, of: 0, days: PREVIEW_DAYS, examples: [] };
  const draft = normalizeRule(raw);
  const account = mail.account();
  if (!draft || !isMailRule(draft) || !account) return none;
  const envelopes = mail
    .envelopes(account.id, Date.now() - PREVIEW_DAYS * DAY_MS)
    .map((envelope) => ({ envelope, mail: envelopeFacts(envelope) }));
  const picked = previewIntake(rules.list(), draft, envelopes);
  return {
    picks: picked.length,
    of: envelopes.length,
    days: PREVIEW_DAYS,
    examples: picked.slice(0, EXAMPLES).map(({ envelope }) => ({
      id: envelope.id,
      folder: envelope.folder,
      ...(envelope.from ? { from: envelope.from } : {}),
      subject: envelope.subject,
      date: envelope.sentAt,
    })),
  };
}
