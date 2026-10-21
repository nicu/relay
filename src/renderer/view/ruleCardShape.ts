// The Assistant's rule card (docs/assistant.md › Rule tools): a proposed
// rule as the card draws it — its sentence, the heads-up `rules.check` gave
// (in the editor's words), and the stored-changes question.

import type { MessageRule } from '../../shared/conversations';
import type { RuleCheck } from '../../shared/rules/check';
import type { Rule } from '../../shared/rules/model';
import {
  impactMoves,
  ruleSentence,
  saveImpactKeys,
  saveImpactText,
  warningText,
  warningTone,
  type RuleToken,
} from '../../shared/rules/text';

export interface RuleFindingView {
  tone: 'warning' | 'info';
  text: string;
}

export interface RuleCardView {
  /** The card's head: "Rule proposed", or "Change to “Name”". */
  title: string;
  name: string;
  tokens: RuleToken[];
  /** The heads-up, a line each. */
  findings: RuleFindingView[];
  /** The stored-changes question and its keys; null: nothing moves. */
  impact: { text: string; keys: string } | null;
  /** Created: the rules hold it as proposed; dismissed: folded. */
  state: 'proposed' | 'created' | 'dismissed';
  /** Create rule, or Save rule over the one it changes. */
  createLabel: string;
  /** Once created: "Created “Name”", "Saved “Name”". */
  outcome: string;
}

/** The heads-up `rules.check` gave, a line each (older checks have none). */
export function ruleFindings(check: RuleCheck | undefined): RuleFindingView[] {
  return (check?.warnings ?? []).map((warning) => ({
    tone: warningTone(warning),
    text: warningText(warning),
  }));
}

/** Same rule, but for the switch the list owns. */
const sameRule = (a: Rule, b: Rule) =>
  JSON.stringify({ ...a, enabled: true }) ===
  JSON.stringify({ ...b, enabled: true });

/**
 * The card for a proposal; `saved` is the rule with its id in the list now,
 * if any. A new rule counts as created once the list holds its id; a change
 * once the saved rule is the proposed one (so undo brings the card back).
 */
export function ruleCardView(
  proposal: MessageRule,
  saved: Rule | undefined,
): RuleCardView {
  const { rule, check, replaces } = proposal;
  const created = !!saved && (!replaces || sameRule(saved, rule));
  return {
    title: replaces ? `Change to “${replaces.name}”` : 'Rule proposed',
    name: rule.name,
    tokens: ruleSentence(rule),
    findings: ruleFindings(check),
    impact:
      check && impactMoves(check.impact)
        ? {
            text: saveImpactText(check.impact),
            keys: saveImpactKeys(check.impact),
          }
        : null,
    state:
      proposal.state === 'dismissed'
        ? 'dismissed'
        : created
          ? 'created'
          : 'proposed',
    createLabel: replaces ? 'Save rule' : 'Create rule',
    outcome: `${replaces ? 'Saved' : 'Created'} “${rule.name}”`,
  };
}
