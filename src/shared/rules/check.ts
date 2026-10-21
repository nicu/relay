// What a rule does before it's saved (docs/rules.md › Heads-up, Saving:
// stored changes, From the Assistant and MCP): what's worth knowing about it
// among the other rules, examples built from its conditions, one change
// tested against every rule, and what saving would move in Inbox. Shapes
// only; main computes them.

import type { ChangeKind, Rule, StatusRef, UserRef } from './model';
import type { Role } from '../involvement';
import type { Level, RuleOutcome } from './run';

/** How long back the checks and the stored-changes question look. */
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
  /** `link` changes: the link as the user's issue reads it ("is blocked by"). */
  linkRelation?: string;
  /** `assigned`: whom it went to (absent: me); `unassigned`: absent, nobody. */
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

/**
 * A rule as an agent describes it (`rules.draft`); the factory builds the
 * rule. Always a change rule ("When something changes"); other kinds are
 * made in the editor.
 */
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
  /** `link` changes: the link as the user's issue reads it ("is blocked by"). */
  linkRelation?: string[];
  /** Changed by: `others` (default), `me`, `anyone`, or a person. */
  by?: 'others' | 'me' | 'anyone' | UserRef;
  role?: Role[];
  then: {
    level: 'needs_me' | 'hide' | 'clear';
    /** Inbox's "Here because" (needs_me). */
    reason?: string;
    notify?: boolean;
  };
}

export interface RuleDraftResult {
  rule?: Rule;
  /** The rule as a sentence. */
  sentence?: string;
  /** Names it couldn't resolve, each with its candidates. */
  unresolved: { value: string; candidates: StatusMatch[] }[];
}

/** Another rule a warning is about. */
export interface RuleRef {
  id: string;
  name: string;
}

/**
 * Something worth knowing about a rule among the others (docs/rules.md ›
 * Heads-up). Words: `warningText` in text.ts.
 */
export type RuleWarning =
  /** Another rule matches the same changes with the same actions. */
  | { kind: 'duplicate'; rule: RuleRef }
  /** Another rule already gives these changes the same level; this adds `adds`. */
  | { kind: 'covered'; rule: RuleRef; adds: string[] }
  /** A rule for specific issues does the same for its keys: add `issues` there. */
  | { kind: 'extends'; rule: RuleRef; issues: string[]; theirs: string[] }
  /** A rule above with Stop hides or clears these changes first. */
  | { kind: 'blocked'; rule: RuleRef }
  /** This rule stops, and hides or clears changes `rule` below sends to Inbox. */
  | { kind: 'shadows'; rule: RuleRef }
  /**
   * This rule hides or clears without Stop, and `rule` still sends these
   * changes to Inbox (Inbox wins); `above`: that rule runs before this one.
   */
  | { kind: 'noEffect'; rule: RuleRef; above: boolean }
  /** No change can satisfy the conditions. */
  | { kind: 'neverMatches'; reason: string }
  /** It would have sent `count` changes to Inbox in the last 30 days. */
  | { kind: 'noisy'; count: number }
  /** Issue is names keys outside the involved set: it never sees their changes. */
  | { kind: 'unknownIssues'; issues: string[] };

/** More changes to Inbox in the last 30 days than this is `noisy`. */
export const NOISY_CHANGES = 20;

/** `rules.check`: how a draft sits among the saved rules. */
export interface RuleCheck {
  /** Empty when there's nothing to say. */
  warnings: RuleWarning[];
  /** Made-up changes from its conditions, for agents and Test a change…; the editor doesn't list them. */
  examples: RuleExample[];
  impact: SaveImpact;
}
