// Intake rules (docs/plans/email.md › Intake rules): which new messages
// Relay reads at all. One pure pass over an envelope, in list order, the
// same evaluation as every other rule: a matching rule with Analyse picks
// it; Stop other rules ends the pass there, so a rule above with no action
// and Stop keeps a sender out. No intake rule, nothing is read.

import { isMailRule, type Rule } from '../../shared/rules/model';
import type { ConditionTrace } from '../../shared/rules/run';
import { evaluate, type EvalContext } from './evaluate';
import type { EnvelopeFacts } from './facts';

export interface IntakeDecision {
  picked: boolean;
  /** The rule that picked it. */
  ruleId?: string;
}

/** The intake rules that run: enabled, without a problem, in list order. */
export const intakeRules = (rules: Rule[]) =>
  rules.filter((rule) => isMailRule(rule) && rule.enabled && !rule.problem);

// Envelope fields read nothing from the context; evaluate() takes one.
const CONTEXT: EvalContext = {
  me: '',
  now: 0,
  work: { hoursPerDay: 0, calendar: { workingDays: [], daysOff: [] } },
};

/**
 * Every intake rule over one envelope, until one stops: the first one that
 * matches with Analyse picks it. `rules` are already `intakeRules`.
 */
export function intakeOf(
  rules: Rule[],
  mail: EnvelopeFacts,
  onMatch?: (rule: Rule, trace: ConditionTrace[]) => void,
): IntakeDecision {
  let decision: IntakeDecision = { picked: false };
  for (const rule of rules) {
    const { matched, trace } = evaluate(rule, { kind: 'mail', mail }, CONTEXT);
    if (!matched) continue;
    onMatch?.(rule, trace);
    if (!decision.picked && rule.then.some((a) => a.do === 'analyse')) {
      decision = { picked: true, ruleId: rule.id };
    }
    if (rule.options.stopOnMatch) break;
  }
  return decision;
}

/**
 * A draft intake rule's dry run (Rules › Preview): the draft in its place
 * (over the saved rule it edits, else first), over the envelopes given;
 * what it picks there, the newest first.
 */
export function previewIntake<T extends { mail: EnvelopeFacts }>(
  saved: Rule[],
  draft: Rule,
  envelopes: T[],
): T[] {
  const placed = saved.some((r) => r.id === draft.id)
    ? saved.map((r) => (r.id === draft.id ? draft : r))
    : [draft, ...saved];
  // A draft is checked as if on: the Preview says what it would do.
  const rules = intakeRules(
    placed.map((r) => (r.id === draft.id ? { ...r, enabled: true } : r)),
  );
  if (!rules.some((r) => r.id === draft.id)) return [];
  return envelopes.filter(
    (envelope) => intakeOf(rules, envelope.mail).ruleId === draft.id,
  );
}
