// MailFacts: the analysis as a model may see it. Each field is copied by
// name, never spread, so no span, sentence or other words of the text can
// ride along on an object the Analysis shares (docs/plans/email.md › The
// LLM boundary).

import type { Analysis, MailFacts } from './types';

const signal = <T>(s: { value: T; score: number }) => ({
  value: s.value,
  score: s.score,
});

const dayFact = (d: { day: string; time?: string }) =>
  d.time ? { day: d.day, time: d.time } : { day: d.day };

export function toFacts(
  analysis: Analysis,
  options: { senderDomain?: string } = {},
): MailFacts {
  const facts: MailFacts = {
    version: analysis.version,
    actionRequired: signal(analysis.actionRequired),
    urgency: signal(analysis.urgency),
    tone: signal(analysis.tone),
    dates: analysis.dates.map(dayFact),
    keywords: analysis.keywords.map((k) => ({ text: k.text, score: k.score })),
    references: analysis.references.map((r) => ({
      kind: r.kind,
      id: r.id,
      tier: r.tier,
      score: r.score,
    })),
  };
  if (analysis.due) facts.due = dayFact(analysis.due);
  if (options.senderDomain) facts.senderDomain = options.senderDomain;
  return facts;
}
