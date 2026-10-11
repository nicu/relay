// A dry run, shown as Needs me would look: the items the rules would add to
// or take out of Needs me compared with now, each with why it matched and
// what it would do. Apply makes only the changes the user kept.

import type { InboxItem } from '../data/inbox';
import type { RuleOutcome, RunResult } from './run';

/** What happens to an item if the preview is applied. */
export type PreviewChange =
  /** Not in Needs me now; would be. */
  | 'enters'
  /** In Needs me now; would leave it (its events would be hidden). */
  | 'leaves'
  /** A Jira change a rule wants, new. */
  | 'asks';

export interface PreviewItem {
  /**
   * The item as Needs me would show it (for `leaves`: as it shows now). An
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
