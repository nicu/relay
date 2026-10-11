// How dry run items look: Needs me's rows and detail, plus the rule that
// matched, why, and what it would do.

import type { InboxItem } from '../../shared/data/inbox';
import type { PreviewItem } from '../../shared/rules/preview';
import type { ActionOutcome, RuleOutcome } from '../../shared/rules/run';
import type { OutcomeView } from '../presenters/DryRunOutcomesPresenter';
import { itemRow } from './inboxShape';
import { ACTION_IDENTITY } from './RulesModel';

/**
 * One outcome per rule: `issue:` items repeat a rule once per event, so keep
 * the first matched one (else the first, for "No longer matches").
 */
export function outcomesOf(preview: PreviewItem): RuleOutcome[] {
  const byRule = new Map<string, RuleOutcome>();
  for (const outcome of preview.outcomes) {
    const seen = byRule.get(outcome.ruleId);
    if (!seen || (!seen.matched && outcome.matched)) {
      byRule.set(outcome.ruleId, outcome);
    }
  }
  return [...byRule.values()];
}

/**
 * How many changes applying this item makes. An ask is one: it creates the
 * ask. An `issue:` or `rule:` item makes only its own changes (levels,
 * matches), never the asks its rules would raise: those are their own ask
 * items. Leaving Needs me is one even when no rule matches any more.
 */
export function changeCount(preview: PreviewItem) {
  if (preview.change === 'asks') return 1;
  const actions = outcomesOf(preview)
    .filter((outcome) => outcome.matched)
    .flatMap((outcome) => outcome.actions)
    .filter((action) => action.status === 'would_run').length;
  return preview.change === 'leaves' ? Math.max(1, actions) : actions;
}

/**
 * Whether applying this item changes anything: the unit of "Apply N
 * changes", as `rules.applyPreview` counts what it changed (one per item).
 */
export const applies = (preview: PreviewItem) => changeCount(preview) > 0;

/** The rule the row names: the first that matched, else the item's own. */
export function ruleOf(preview: PreviewItem) {
  const outcomes = outcomesOf(preview);
  const outcome = outcomes.find((o) => o.matched) ?? outcomes[0];
  if (outcome) return { id: outcome.ruleId, name: outcome.ruleName };
  const rule = preview.item.rule;
  return rule ? { id: rule.id, name: rule.name } : undefined;
}

/** Why it's here, short: "Testing - Dev → Construction", "assigned to you". */
export function whyText(item: InboxItem, now: number) {
  const headline = item.headline;
  if (
    !item.ask &&
    headline?.type === 'status' &&
    headline.from &&
    headline.to
  ) {
    return `${headline.from} → ${headline.to}`;
  }
  return itemRow(item, now).text;
}

const STATUS_TEXT: Record<
  ActionOutcome['status'],
  { text: string; tone: OutcomeView['actions'][number]['statusTone'] }
> = {
  would_run: { text: 'would run', tone: 'muted' },
  asks_first: { text: 'asks first', tone: 'muted' },
  skipped: { text: 'skipped', tone: 'info' },
  done: { text: 'done', tone: 'ok' },
  failed: { text: 'failed', tone: 'bad' },
};

/** The detail's "Why it matched" and "What it would do", per rule. */
export function outcomeViews(preview: PreviewItem): OutcomeView[] {
  return outcomesOf(preview).map((outcome) => {
    const count = outcome.conditions.length;
    return {
      ruleId: outcome.ruleId,
      ruleName: outcome.ruleName,
      match: !outcome.matched
        ? 'No longer matches'
        : count > 1
          ? `all ${count} conditions`
          : undefined,
      conditions: outcome.conditions,
      actions: outcome.actions.map((action) => {
        const status = STATUS_TEXT[action.status];
        const identity = ACTION_IDENTITY[action.do];
        return {
          icon: identity.icon,
          tone: identity.tone,
          label: action.label,
          status: status.text,
          reason: action.reason,
          statusTone: status.tone,
        };
      }),
    };
  });
}

/** The JSON tab: the item's change and the engine's outcomes for it. */
export function itemJson(preview: PreviewItem) {
  return JSON.stringify(
    {
      id: preview.item.id,
      issue: preview.item.issue?.key,
      change: preview.change,
      outcomes: preview.outcomes,
    },
    null,
    2,
  );
}
