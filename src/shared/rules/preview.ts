// A dry run, shown as Inbox would look: the items the rules would add to
// or take out of Inbox compared with now, each with why it matched and
// what it would do. Apply makes only the changes the user kept.

import type { InboxItem } from '../data/inbox';
import type { RuleOutcome, RunResult } from './run';

/** What happens to an item if the preview is applied. */
export type PreviewChange =
  /** Not in Inbox now; would be. */
  | 'enters'
  /** In Inbox now; would leave it (its events would be hidden). */
  | 'leaves'
  /** A Jira change a rule wants, new. */
  | 'asks'
  /**
   * What Ask the Assistant would draft, as its Inbox item will read once
   * ready. Shown only: a dry run never runs the model, and applying one
   * never drafts.
   */
  | 'drafts';

export interface PreviewItem {
  /**
   * The item as Inbox would show it (for `leaves`: as it shows now). An
   * ask's id is its `stableAskId`, the same on every run.
   */
  item: InboxItem;
  change: PreviewChange;
  /** The rules that matched this item's subjects, with traces and actions. */
  outcomes: RuleOutcome[];
}

export interface DryRunPreview {
  /** When it was computed (epoch ms). */
  at: number;
  /** The rules it ran: all enabled ones, or the one asked for. */
  ruleIds: string[];
  /** Issues and days checked. */
  checked: number;
  items: PreviewItem[];
  /** Rule names by id, for "Rule: …" and "Hidden by …". */
  ruleNames: Record<string, string>;
  /**
   * The engine's result for the JSON tab: only the subjects behind `items`,
   * actions marked as applying would treat them, summary counted over those.
   */
  result: RunResult;
}

/**
 * An ask id without the run time state-rule ask ids carry, so a fresh
 * preview's ask matches the one the user kept. Preview ask items use it as
 * their id.
 */
export const stableAskId = (id: string) =>
  id.replace(/:\d{13}(?=(:\d+)?$)/, '');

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
 * items. Leaving Inbox is one even when no rule matches any more.
 */
export function changeCount(preview: PreviewItem) {
  if (preview.change === 'asks') return 1;
  if (preview.change === 'drafts') return 0;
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
