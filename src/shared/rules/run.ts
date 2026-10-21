// What a run of the rules returns: JSON for the UI, ⌘K, and later the Runs
// tab and MCP. Every run is stored with its result.

import { plural } from '../format';
import type { ActionKind, TriggerType } from './model';

/** What started a run. */
export type RunSource =
  | 'change'
  | 'sync'
  | 'schedule'
  | 'catch-up'
  | 'palette'
  | 'editor'
  | 'resort';

export type ActionStatus =
  | 'would_run'
  | 'done'
  | 'asks_first'
  | 'skipped'
  | 'failed';

export interface ConditionTrace {
  /** "Status moved to is Building". */
  label: string;
  ok: boolean;
  /** The value the engine saw. */
  seen: string;
  /** A group's own rows. */
  rows?: ConditionTrace[];
}

export interface ActionOutcome {
  do: ActionKind;
  label: string;
  status: ActionStatus;
  reason?: string;
}

export interface RuleOutcome {
  ruleId: string;
  ruleName: string;
  matched: boolean;
  conditions: ConditionTrace[];
  actions: ActionOutcome[];
}

/**
 * Where an event lands: Inbox, hidden, or hidden and clearing its issue's
 * item (what came before it leaves Inbox).
 */
export type Level = 'needs_me' | 'clears' | 'hidden';

export interface SubjectResult {
  /** Issue key, or ISO day for day rules. */
  subject: string;
  /** Set when the subject is an event on the issue. */
  eventId?: string;
  title: string;
  /** For events: where it landed. */
  level?: Level;
  /** Rules that matched, in the order they ran. */
  rules: RuleOutcome[];
}

export interface RunSummary {
  subjects: number;
  matched: number;
  actions: number;
  skipped: number;
}

export interface RunResult {
  at: number;
  trigger: TriggerType;
  source: RunSource;
  dryRun: boolean;
  subjects: SubjectResult[];
  summary: RunSummary;
}

/** A logged run, without its full result. */
export interface RunLogEntry {
  id: number;
  at: number;
  trigger: TriggerType;
  /**
   * `dry-run`: applied from the old dry run screen; still on runs logged
   * before it was replaced by the editor's Preview, until they're pruned.
   */
  source: RunSource | 'dry-run';
  dryRun: boolean;
  summary: RunSummary;
}

/** "3 issues · 2 rules matched, 5 actions". */
export function summaryText(summary: RunSummary) {
  return `${plural(summary.subjects, 'subject')} · ${plural(summary.matched, 'match', 'matches')}, ${plural(summary.actions, 'action')}${summary.skipped ? ` · ${summary.skipped} skipped` : ''}`;
}
