// What a run of the rules returns: JSON for the UI, ⌘K, and later the Runs
// tab and MCP. Every run is stored with its result.

import { plural } from '../format';
import type { ActionKind } from './model';

/**
 * Which rules a run looks at (docs/rules.md › Engine): `change` runs change
 * rules over new events; `sync` state and day rules over the issues and
 * workdays as they are; `schedule` the summary rules due; `check` every
 * kind, as a dry run (MCP `preview_rules`).
 */
export type RunTrigger = 'change' | 'sync' | 'schedule' | 'check';

/** What started a run. */
export type RunSource =
  | 'change'
  | 'sync'
  | 'schedule'
  | 'catch-up'
  | 'manual'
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
  trigger: RunTrigger;
  source: RunSource;
  dryRun: boolean;
  subjects: SubjectResult[];
  summary: RunSummary;
}

/** A logged run, without its full result. */
export interface RunLogEntry {
  id: number;
  at: number;
  /** A `RunTrigger`; runs logged by older versions may read otherwise until pruned. */
  trigger: string;
  /** A `RunSource`; runs logged by older versions may read otherwise until pruned. */
  source: string;
  dryRun: boolean;
  summary: RunSummary;
}

/**
 * One rule's part of a logged run (query `ruleRuns`): the subjects it
 * matched, with its trace. A run logs only the rules that matched, so a
 * rule absent from a run didn't.
 */
export interface RuleRunEntry {
  id: number;
  at: number;
  trigger: string;
  source: string;
  dryRun: boolean;
  matches: (Pick<SubjectResult, 'subject' | 'title' | 'level'> & {
    outcome: RuleOutcome;
  })[];
}

/** "3 issues · 2 rules matched, 5 actions". */
export function summaryText(summary: RunSummary) {
  return `${plural(summary.subjects, 'subject')} · ${plural(summary.matched, 'match', 'matches')}, ${plural(summary.actions, 'action')}${summary.skipped ? ` · ${summary.skipped} skipped` : ''}`;
}
