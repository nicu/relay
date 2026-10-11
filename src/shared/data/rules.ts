// Renderer-facing rule data: the list with its match counts, one rule's
// recent matches, the status picker's values, and re-sort previews.

import type { IssueStatus } from './models';
import type { Rule } from '../rules/model';
import type { RunLogEntry } from '../rules/run';

export interface RuleEntry {
  rule: Rule;
  /** Matches in applied runs over the last 30 days. */
  hits: number;
}

export interface RulesData {
  rules: RuleEntry[];
  /** The latest runs, newest first. */
  runs: RunLogEntry[];
}

/** One match in a rule's "Last 30 days" list. */
export interface RuleHitEntry {
  /** Issue key, or ISO day for day rules. */
  subject: string;
  title: string;
  at: number;
}

export interface ProjectStatuses {
  projectKey: string;
  statuses: IssueStatus[];
}

/** What re-sorting stored events with the current rules would change. */
export interface ResortPreview {
  /** Issues that would gain Needs me events, and lose all of theirs. */
  intoNeedsMe: number;
  outOfNeedsMe: number;
  /** Events whose level would change. */
  events: number;
}
