// Renderer-facing rule data: the list with its match counts, one rule's
// recent matches, the status picker's values, and re-sort previews.

import type { IssueStatus } from './models';
import type { Action, Rule } from '../rules/model';
import type { RunLogEntry } from '../rules/run';

export interface RuleEntry {
  rule: Rule;
}

export interface RulesData {
  rules: RuleEntry[];
  /** The latest runs, newest first. */
  runs: RunLogEntry[];
}

/**
 * A rule's Jira action waiting for the user (an action that asks first):
 * in the review with MCP requests and change sets, never Inbox
 * (docs/rules.md › Actions that ask first).
 */
export interface PendingRuleAsk {
  id: string;
  ruleId: string;
  /** The rule's name, `''` once it was deleted. */
  ruleName: string;
  issueKey: string;
  /** The issue's summary, `''` when it isn't stored. */
  issueSummary: string;
  action: Action;
  /** "Move to Ready to test", "Comment “Passed dev testing”". */
  text: string;
  createdAt: number;
}

export interface ProjectStatuses {
  projectKey: string;
  statuses: IssueStatus[];
}
