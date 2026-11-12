// An epic's decision record (docs/plans/decision-record.md): short entries
// saying what was decided, when, by whom, and where (a comment, an issue).
// Kept in Relay only, written by main; nothing reaches Jira. Pure, so main,
// MCP, the change sets and the window decide the same way.

import type { IssueComment, IssueSummary, Person } from './data/models';
import { dayStart, isoDate } from './calendar';
import { formatDayMonth } from './format';
import { isIssueKey } from './issue-key';
import { plainMarkdown } from './markdown';
import { issueTypeKind } from './workflow';

/** Where a decision was made: a comment on an issue, or an issue. None: null. */
export type DecisionSource =
  | { kind: 'comment'; issueKey: string; commentId: string }
  | { kind: 'issue'; issueKey: string };

export interface Decision {
  id: string;
  /** The epic it is recorded on. */
  epicKey: string;
  /** What was decided, in a sentence or two. */
  text: string;
  /** When: the source's time, else when it was recorded. Epoch ms. */
  decidedAt: number;
  /** Who decided: the comment's author, someone named, or unknown. */
  decidedBy: Person | null;
  source: DecisionSource | null;
  createdAt: number;
}

/** A decision before it is kept: what the dialog shows to edit. */
export type DecisionDraft = Omit<Decision, 'id' | 'createdAt'>;

/** Longest text a decision keeps. */
export const DECISION_TEXT_MAX = 2_000;

export const newDecisionId = () => `decision-${crypto.randomUUID()}`;

/** The text as kept: trimmed, cut at `DECISION_TEXT_MAX`; '' when it has none. */
export const decisionText = (text: string) =>
  text.trim().slice(0, DECISION_TEXT_MAX);

/**
 * The epic a decision about `issue` is recorded on: the issue itself when
 * it is an epic, else its epic; none: null.
 */
export function decisionEpicOf(
  issue: Pick<IssueSummary, 'key' | 'type' | 'epic'>,
): string | null {
  if (issueTypeKind(issue.type) === 'epic') return issue.key;
  return issue.epic?.key ?? null;
}

/** Why a source can't be kept; null when it can. */
export function decisionSourceProblem(
  source: DecisionSource | null | undefined,
): string | null {
  if (!source) return null;
  if (!isIssueKey(source.issueKey)) {
    return `${source.issueKey} isn't an issue key.`;
  }
  if (source.kind === 'comment' && !source.commentId.trim()) {
    return 'A comment source needs the comment’s id.';
  }
  return null;
}

/**
 * A decision prefilled from an issue and, when it came from one, a comment:
 * the selection (else the comment's words) as its text, the comment's
 * author and time, the comment (else the issue) as its source; one written
 * on the epic itself has none. An issue in no epic has nowhere to keep it:
 * `error` says so.
 */
export function decisionDraft(input: {
  issue: Pick<IssueSummary, 'key' | 'type' | 'epic'>;
  comment?: Pick<IssueComment, 'id' | 'author' | 'body' | 'createdAt'>;
  /** The text selected when it was asked for. */
  text?: string;
  now: number;
}): DecisionDraft | { error: string } {
  const { issue, comment, now } = input;
  const epicKey = decisionEpicOf(issue);
  if (!epicKey) {
    return {
      error: `${issue.key} is in no epic: a decision is kept on an epic.`,
    };
  }
  const text =
    input.text?.trim() || (comment ? plainMarkdown(comment.body) : '');
  return {
    epicKey,
    text: decisionText(text),
    decidedAt: comment?.createdAt ?? now,
    decidedBy: comment?.author ?? null,
    source: comment
      ? { kind: 'comment', issueKey: issue.key, commentId: comment.id }
      : issue.key === epicKey
        ? null
        : { kind: 'issue', issueKey: issue.key },
  };
}

/** A decision's day as a date field shows it: `2026-11-12`, local. */
export const decisionDay = (decidedAt: number) => isoDate(new Date(decidedAt));

/**
 * When a decision was made once its day is changed to `day`: as it was on
 * the same day, else that day's local noon; an empty or unreadable day
 * keeps it.
 */
export function decidedOn(day: string, decidedAt: number): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day === decisionDay(decidedAt))
    return decidedAt;
  const start = dayStart(day);
  return Number.isNaN(start) ? decidedAt : start + 12 * 60 * 60 * 1000;
}

/** "Comment on PAY-12", "PAY-12"; none: null. */
export function decisionSourceText(source: DecisionSource | null) {
  if (!source) return null;
  return source.kind === 'comment'
    ? `Comment on ${source.issueKey}`
    : source.issueKey;
}

/**
 * A decision's line under its text: `12 Nov · Ana Pop`, the year when it
 * isn't `now`'s; who is left out when unknown.
 */
export function decisionMeta(
  decision: Pick<Decision, 'decidedAt' | 'decidedBy'>,
  now: number,
): string {
  const year =
    new Date(decision.decidedAt).getFullYear() !== new Date(now).getFullYear();
  return [
    formatDayMonth(decision.decidedAt, { year }),
    ...(decision.decidedBy ? [decision.decidedBy.name] : []),
  ].join(' · ');
}
