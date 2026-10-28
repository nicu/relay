// A mail thread's roll-up (docs/plans/email.md › Messages and threads), from
// its messages' analyses. Pure: the same messages always roll up the same.

import { saysSettled, type Reference } from '../../shared/analysis';
import type { MailMessage } from '../../shared/mail';
import type { MailRollUp } from '../db/mail';

export interface RollUpInput {
  /** Oldest first. */
  messages: MailMessage[];
  /** The user's own addresses: their messages ask nothing of them. */
  mine: (message: MailMessage) => boolean;
  /** When the user's reply (from Sent) answered it. */
  answeredAt: number | null;
  /** The thread's Inbox item was cleared (Done) through this time. */
  doneThrough?: number | null;
}

const NOTHING: MailRollUp = {
  openAction: null,
  urgency: null,
  tone: null,
  due: null,
  gist: null,
  refs: null,
};

/** Every message's references, each once (its best tier, then score), tier 1 first. */
export function unionRefs(lists: Reference[][]): Reference[] {
  const best = new Map<string, Reference>();
  for (const ref of lists.flat()) {
    const id = `${ref.kind}:${ref.id}`;
    const known = best.get(id);
    if (
      !known ||
      ref.tier < known.tier ||
      (ref.tier === known.tier && ref.score > known.score)
    ) {
      best.set(id, ref);
    }
  }
  return [...best.values()].sort(
    (a, b) => a.tier - b.tier || b.score - a.score,
  );
}

/**
 * The roll-up: every reference (tier 1 first); the latest message's urgency,
 * tone and main ideas (the gist); the open action, the latest message from
 * someone else that asks the user, until the user answers, a later message
 * says it's settled, or Done; the nearest due date since the last answer.
 */
export function rollUp(input: RollUpInput): MailRollUp {
  const read = input.messages.filter((m) => !m.removed && m.analysis);
  if (read.length === 0) return NOTHING;
  const latest = read[read.length - 1];
  const latestAnalysis = latest.analysis!;

  const asking = [...read]
    .reverse()
    .find(
      (m) =>
        !m.sent && !input.mine(m) && m.analysis!.actionRequired.value === 'yes',
    );
  const closed =
    !asking ||
    (input.answeredAt !== null && input.answeredAt >= asking.date) ||
    (input.doneThrough != null && input.doneThrough >= asking.date) ||
    read.some(
      (m) => m.date > asking.date && m.text !== null && saysSettled(m.text),
    );
  const evidence = asking?.analysis!.actionRequired.evidence[0]?.text ?? '';

  const since = input.answeredAt ?? -Infinity;
  const dues = read
    .filter((m) => m.date > since && m.analysis!.due)
    .map((m) => m.analysis!.due!.day)
    .sort();

  const refs = unionRefs(read.map((m) => m.analysis!.references));
  const gist = latestAnalysis.mainIdeas.map((s) => s.text);
  return {
    openAction:
      asking && !closed
        ? {
            messageId: asking.id,
            ...(asking.from ? { from: asking.from } : {}),
            evidence,
          }
        : null,
    urgency: latestAnalysis.urgency.value,
    tone: latestAnalysis.tone.value,
    due: dues[0] ?? null,
    gist: gist.length > 0 ? gist : null,
    refs: refs.length > 0 ? refs : null,
  };
}
