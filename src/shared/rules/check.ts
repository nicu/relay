// What a rule does before it's saved (docs/rules.md › Preview, Saving:
// stored changes, From the Assistant and MCP): examples built from its
// conditions, what it caught in the last 30 days, one change tested against
// every rule, what saving would move in Inbox, and the agent's checks.
// Shapes only; main computes them.

import type { ChangeKind, Rule, RuleEnds, StatusRef, UserRef } from './model';
import type { Role } from '../involvement';
import type { Level, RuleOutcome } from './run';

/** How long back previews and the stored-changes question look. */
export const PREVIEW_DAYS = 30;

/** A rule's verdict on one change, issue state or workday, across every rule. */
export interface Verdict {
  /** The change as Inbox words it ("Misi Reman changed status: A → B"), or the state or day. */
  text: string;
  issueKey?: string;
  issueTitle?: string;
  /** ISO day, for day rules. */
  day?: string;
  /** This rule matched. */
  matched: boolean;
  /** The condition that decided ("Changed by is not me"): the one flipped, or the first that failed. */
  decidedBy?: string;
  /** Where it lands with every rule (the draft in its place); absent for state and day rules. */
  level?: Level;
  /** The rule that set the level. */
  levelRule?: { id: string; name: string };
  /** A desktop notification would show (a Notify action, or Notify for Inbox items). */
  notifies: boolean;
  /** What other rules did: "Also reaches Inbox via …", "Hidden first: … stops it". */
  notes: string[];
  /** Every rule's outcome, in list order. */
  outcomes: RuleOutcome[];
}

export interface RuleExample extends Verdict {
  /** The made-up `ABC-1 · Example issue`: no stored issue fits. */
  madeUp: boolean;
  /** `match`: every condition holds; `miss`: one condition flipped. */
  kind: 'match' | 'miss';
}

/** A stored change of the last 30 days the rule matches. */
export interface RecentMatch {
  issueKey: string;
  issueTitle: string;
  eventId?: string;
  /** Epoch ms of the change. */
  at: number;
  text: string;
  /** Against Inbox today. */
  change: 'comes_in' | 'leaves' | 'same';
}

/** `rules.previewRule`: the editor's Preview. */
export interface RulePreview {
  at: number;
  /** At most six. */
  examples: RuleExample[];
  recent: { total: number; rows: RecentMatch[] };
}

/** One change to test against every rule (`rules.testChange`, `rules_test`). */
export interface TestChange {
  /** A stored issue; absent: the made-up example issue. */
  issueKey?: string;
  kind: Exclude<ChangeKind, 'any'>;
  statusFrom?: StatusRef;
  statusTo?: StatusRef;
  /** Who made it; absent: someone else. */
  by?: UserRef;
  /** `field` changes: the field's name. */
  field?: string;
  /** `assigned`: whom it went to; absent: me. */
  assignee?: UserRef;
}

export type TestResult = Verdict;

/**
 * What saving a rule list would move in Inbox, over the stored changes of
 * the last 30 days. An item leaves only when a rule explicitly hides or
 * clears its events; one that just stops matching stays.
 */
export interface SaveImpact {
  comesIn: number;
  leaves: number;
  /** Issue keys of what comes in and what leaves, for the question's tooltip. */
  comesInKeys: string[];
  leavesKeys: string[];
}

/** A status a spoken name may mean (`rules.findStatus`). */
export interface StatusMatch {
  status: StatusRef;
  projects: string[];
  category: 'new' | 'indeterminate' | 'done';
  /** 1 exact (ignoring case, spaces, punctuation), lower is looser. */
  score: number;
}

/** A rule as an agent describes it (`rules.draft`); the factory builds the rule. */
export interface RuleSpec {
  name?: string;
  /** Issue is: a rule for specific issues. */
  issues?: string[];
  projects?: string[];
  change: ChangeKind;
  /** Status names or refs; names resolve as `rules.findStatus` does. */
  statusFrom?: (string | StatusRef)[];
  statusTo?: (string | StatusRef)[];
  field?: string;
  /** Changed by: `others` (default), `me`, `anyone`, or a person. */
  by?: 'others' | 'me' | 'anyone' | UserRef;
  role?: Role[];
  then: {
    level: 'needs_me' | 'hide' | 'clear';
    /** Inbox's "Here because" (needs_me). */
    reason?: string;
    notify?: boolean;
  };
  ends?: RuleEnds;
}

export interface RuleDraftResult {
  rule?: Rule;
  /** The rule as a sentence. */
  sentence?: string;
  /** Names it couldn't resolve, each with its candidates. */
  unresolved: { value: string; candidates: StatusMatch[] }[];
}

/** `rules.check`: how a draft sits among the saved rules. */
export interface RuleCheck {
  /** Saved rules matching the same changes with the same actions. */
  duplicates: { id: string; name: string }[];
  /** Saved rules already giving these changes the same level. */
  covered: { id: string; name: string; adds: string[] }[];
  /** A rule for specific issues with the same conditions: add the keys there. */
  extends: { id: string; name: string; issues: string[] }[];
  /** Rules above with Stop that hide or clear these changes first. */
  blocked: { id: string; name: string }[];
  examples: RuleExample[];
  impact: SaveImpact;
}
