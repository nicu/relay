// Rule conditions that hold on evidence (board 4): Bounce-back, Blocker
// done and Waiting on another team. Each reads what's stored about an issue
// (its status moves, its blockers' links and moves) through the pure
// decisions in bug-evidence.ts and blocker-evidence.ts, and gives the line
// its Inbox item reads: "Reopened 2× · QA ↔ In Progress 3×". Pure, so the
// engine, Inbox and tests decide them the same way.

import { blockersDone, waitingOnTeam, type Blocker } from '../blocker-evidence';
import type { BounceBack } from '../bug-evidence';
import type { WorkCalendar } from '../calendar';
import type { Evidence } from '../evidence';
import { conditionRows, type FieldKey, type Rule } from './model';

/** What's stored about one issue that evidence conditions read. */
export interface IssueEvidence {
  /** Its bounce-back over its stored history, or null. */
  bounce: BounceBack | null;
  /** The issues blocking it (its `is blocked by` links), done or not. */
  blockers: Blocker[];
  /** How far back stored history reaches (Keep history for). */
  seenSince: number;
}

/** The fields that hold on evidence, in the order their line is preferred. */
export const EVIDENCE_FIELDS = [
  'bounceBack',
  'blockerDone',
  'waitingOnTeam',
] as const satisfies readonly FieldKey[];

export type EvidenceField = (typeof EVIDENCE_FIELDS)[number];

export const isEvidenceField = (field: FieldKey): field is EvidenceField =>
  (EVIDENCE_FIELDS as readonly FieldKey[]).includes(field);

/** A condition's evidence, and the working days it compares (days fields). */
export interface FieldEvidence {
  evidence: Evidence;
  days?: number;
}

/**
 * What one evidence field finds on an issue, or null when the evidence
 * isn't there (nothing bounced; something still blocks it; no other
 * project's blocker).
 */
export function fieldEvidence(
  field: EvidenceField,
  issue: { projectKey: string; evidence?: IssueEvidence },
  now: number,
  calendar: WorkCalendar,
): FieldEvidence | null {
  const found = issue.evidence;
  if (!found) return null;
  switch (field) {
    case 'bounceBack':
      return found.bounce ? { evidence: found.bounce.evidence } : null;
    case 'blockerDone': {
      const done = blockersDone(found.blockers, now, calendar);
      return done ? { evidence: done.evidence, days: done.days } : null;
    }
    case 'waitingOnTeam': {
      const waiting = waitingOnTeam(
        issue.projectKey,
        found.blockers,
        now,
        calendar,
        found.seenSince,
      );
      return waiting
        ? { evidence: waiting.evidence, days: waiting.days }
        : null;
    }
  }
}

/** Does the rule hold on evidence (any of its rows an evidence field)? */
export const hasEvidenceRows = (rule: Pick<Rule, 'when' | 'event' | 'if'>) =>
  conditionRows(rule).some((row) => isEvidenceField(row.field));

/**
 * The line a state rule's Inbox item reads for an issue: the evidence of
 * its first evidence row that finds any. Null when it has none.
 */
export function ruleEvidence(
  rule: Pick<Rule, 'when' | 'event' | 'if'>,
  issue: { projectKey: string; evidence?: IssueEvidence },
  now: number,
  calendar: WorkCalendar,
): Evidence | null {
  for (const row of conditionRows(rule)) {
    if (!isEvidenceField(row.field)) continue;
    const found = fieldEvidence(row.field, issue, now, calendar);
    if (found) return found.evidence;
  }
  return null;
}
