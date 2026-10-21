// The Assistant's rule card (docs/assistant.md › Rule tools): a proposed
// rule as the card draws it — its sentence, what `rules.check` found, the
// examples as ✓ / ✗ lines, and the stored-changes question.

import type { MessageRule } from '../../shared/conversations';
import type { RuleCheck, SaveImpact } from '../../shared/rules/check';
import type { Rule } from '../../shared/rules/model';
import type { Level } from '../../shared/rules/run';
import { ruleSentence, type RuleToken } from '../../shared/rules/text';

export interface RuleFindingView {
  /** `warn`: it duplicates, is covered or blocked; `info`: extends. */
  tone: 'warn' | 'info';
  text: string;
}

export interface RuleExampleView {
  matched: boolean;
  text: string;
  /** Where it lands with every rule ("Inbox", "Hidden"). */
  level?: string;
}

export interface RuleCardView {
  /** The card's head: "Rule proposed", or "Change to “Name”". */
  title: string;
  name: string;
  tokens: RuleToken[];
  findings: RuleFindingView[];
  examples: RuleExampleView[];
  /** "Also changes Inbox now: 3 come in, 1 leaves"; null: nothing moves. */
  impact: string | null;
  /** Created: the rules hold it as proposed; dismissed: folded. */
  state: 'proposed' | 'created' | 'dismissed';
  /** Create rule, or Save rule over the one it changes. */
  createLabel: string;
  /** Once created: "Created “Name”", "Saved “Name”". */
  outcome: string;
}

const LEVELS: Record<Level, string> = {
  needs_me: 'Inbox',
  clears: 'Cleared',
  hidden: 'Hidden',
};

const quoted = (items: { name: string }[]) =>
  items.map((item) => `“${item.name}”`).join(', ');

/** What `rules.check` found, a line each. */
export function ruleFindings(check: RuleCheck | undefined): RuleFindingView[] {
  if (!check) return [];
  const found: RuleFindingView[] = [];
  if (check.duplicates.length) {
    found.push({
      tone: 'warn',
      text: `${quoted(check.duplicates)} already does exactly this.`,
    });
  }
  for (const rule of check.covered) {
    found.push({
      tone: 'warn',
      text: rule.adds.length
        ? `“${rule.name}” already gives these the same place; this adds ${rule.adds.join(', ')}.`
        : `“${rule.name}” already gives these the same place.`,
    });
  }
  for (const rule of check.extends) {
    found.push({
      tone: 'info',
      text: `“${rule.name}” has the same conditions for ${rule.issues.join(', ')}: the keys could join it.`,
    });
  }
  if (check.blocked.length) {
    found.push({
      tone: 'warn',
      text: `${quoted(check.blocked)} above stops these first.`,
    });
  }
  return found;
}

/** The stored-changes question, as Saving words it; null when nothing moves. */
export function impactText(impact: SaveImpact | undefined): string | null {
  if (!impact || (impact.comesIn === 0 && impact.leaves === 0)) return null;
  const parts = [
    ...(impact.comesIn ? [`${impact.comesIn} come in`] : []),
    ...(impact.leaves
      ? [`${impact.leaves} ${impact.leaves === 1 ? 'leaves' : 'leave'}`]
      : []),
  ];
  return `Also changes Inbox now: ${parts.join(', ')}`;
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
    examples: (check?.examples ?? []).map((example) => ({
      matched: example.matched,
      text: example.text,
      ...(example.level ? { level: LEVELS[example.level] } : {}),
    })),
    impact: impactText(check?.impact),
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
