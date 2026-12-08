// What each of the window's dialogs opens on: the hooks that open them
// (`useWindowDialogs`, `useRuleCommands`) and the containers that draw them
// both need these, so they live below both.
import type { CommandParams } from '../../shared/commands';
import type { Decision, DecisionDraft } from '../../shared/decisions';
import type { Rule } from '../../shared/rules/model';

/**
 * What the review dialog shows (`changes.review`): a change set or an MCP
 * request, by id.
 */
export interface ChangeSetReviewRequest {
  id: string;
  /**
   * Opened on the oldest (the sidebar's review count, ⌘K): after each decision it steps
   * to the next waiting. Opened on one (a skill run here, an undo): it
   * closes.
   */
  queue: boolean;
  /** Those this dialog already decided, while the lists may not say so yet. */
  decided?: readonly string[];
}

/**
 * What the decision dialog shows: a decision to record (`decisions.record`,
 * prefilled) or one recorded, to edit (`decisions.edit`).
 */
export type DecisionRequest =
  | { mode: 'add'; draft: DecisionDraft }
  | { mode: 'edit'; decision: Decision };

/** A plugin's settings dialog (`plugins.settings`): which, and what runs once saved. */
export type PluginSettingsRequest = CommandParams<'plugins.settings'>;

/** A plugin's PDF shown in the viewer (`plugins.showExport`). */
export type ExportViewRequest = CommandParams<'plugins.showExport'> & {
  /** Each showing's own, so the same file made again starts on page 1. */
  shown: number;
};

/** A move the dialog makes (`issues.moveWithFields`). */
export type MoveRequest = CommandParams<'issues.moveWithFields'>;

/** What the form starts with: the page's project and epic, when it has them. */
export interface NewIssueRequest {
  projectKey?: string;
  epicKey?: string;
  /** Its type's kind to start with (New epic), else the project's default. */
  type?: 'epic';
}

/** What the rule dialog opens on: a draft, its title, where focus goes. */
export interface RuleDraftRequest {
  rule: Rule;
  /** "Hide changes like this" unless given ("Notify me when…"). */
  title?: string;
  /** The first value left to pick takes focus (Notify me when…). */
  focusEmpty?: boolean;
}

/** Which playbook to run, on which issue. */
export interface PlaybookRunRequest {
  id: string;
  key: string;
}
