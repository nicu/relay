// Renderer-facing rule data: the list with its match counts, one rule's
// recent matches, the status picker's values, and re-sort previews.

import type { IssueStatus } from './models';
import type { Rule } from '../rules/model';
import type { RunLogEntry } from '../rules/run';

export interface RuleEntry {
  rule: Rule;
}

export interface RulesData {
  rules: RuleEntry[];
  /** The latest runs, newest first. */
  runs: RunLogEntry[];
}

export interface ProjectStatuses {
  projectKey: string;
  statuses: IssueStatus[];
}
