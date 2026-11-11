// How a change set reads: each operation as a line, the text the user may
// edit before applying, its evidence in context, and the set in a sentence.

import { quote as quoted } from '../issue-choices';
import type {
  ChangeField,
  ChangeOp,
  ChangeSet,
  ChangeSetSource,
  ChangeValue,
  Evidence,
  ProposeResult,
} from './model';

export const FIELD_WORDS: Record<ChangeField, string> = {
  status: 'status',
  fixVersions: 'fix versions',
  duedate: 'due date',
  startDate: 'start date',
  labels: 'labels',
  priority: 'priority',
  points: 'story points',
  epic: 'epic',
  summary: 'title',
};

export function valueText(value: ChangeValue): string {
  if (value === null) return '';
  return Array.isArray(value) ? value.join(', ') : String(value);
}

/** One line for the operation: "Comment on PAY-12", "Set PAY-12’s due date to 2026-12-01". */
export function opLabel(op: ChangeOp): string {
  switch (op.kind) {
    case 'createIssue':
      return `New ${op.type} in ${op.projectKey}${op.epicKey ? ` under ${op.epicKey}` : ''}`;
    case 'comment':
      return `Comment on ${op.issueKey}`;
    case 'setField':
      return op.value === null || op.value === ''
        ? `Clear ${op.issueKey}’s ${FIELD_WORDS[op.field]}`
        : op.field === 'status'
          ? `Move ${op.issueKey} to ${valueText(op.value)}`
          : `Set ${op.issueKey}’s ${FIELD_WORDS[op.field]}`;
    case 'link':
      return `Link ${op.issueKey} to ${op.otherKey} (${op.type})`;
    case 'addKnowledge':
      return `Note: ${op.title}`;
  }
}

/** The issue a row stands under; none for a new issue or a note. */
export function opIssueKey(op: ChangeOp): string | undefined {
  return op.kind === 'comment' || op.kind === 'setField' || op.kind === 'link'
    ? op.issueKey
    : undefined;
}

/**
 * What the user may edit before applying: a comment's words, a new
 * issue's title, a field's value (a list as `a, b`), a note's words; a
 * link has none (null).
 */
export function opText(op: ChangeOp): string | null {
  switch (op.kind) {
    case 'createIssue':
      return op.summary;
    case 'comment':
      return op.body;
    case 'setField':
      return valueText(op.value);
    case 'link':
      return null;
    case 'addKnowledge':
      return op.text;
  }
}

const listOf = (text: string) =>
  text
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

/** The operation with its text edited as `opText` shows it; unchanged when it takes none. */
export function withText(op: ChangeOp, text: string): ChangeOp {
  switch (op.kind) {
    case 'createIssue':
      return { ...op, summary: text.trim() || op.summary };
    case 'comment':
      return { ...op, body: text };
    case 'setField': {
      const trimmed = text.trim();
      if (!trimmed) return { ...op, value: null };
      if (op.field === 'labels') {
        return { ...op, value: trimmed.split(/[\s,]+/).filter(Boolean) };
      }
      if (op.field === 'fixVersions') return { ...op, value: listOf(trimmed) };
      if (op.field === 'points') {
        const points = Number(trimmed);
        return { ...op, value: Number.isNaN(points) ? trimmed : points };
      }
      return { ...op, value: trimmed };
    }
    case 'link':
      return op;
    case 'addKnowledge':
      return { ...op, text };
  }
}

/** Characters of context shown on each side of a quote. */
const CONTEXT = 80;

/**
 * The evidence in its context, as runs to draw (`hit`: the quoted words):
 * from the source text when the quote is found there, else the quote alone,
 * flagged `found: false`.
 */
export function evidenceRuns(
  source: string | undefined,
  evidence: Evidence | undefined,
): { runs: { text: string; hit: boolean }[]; found: boolean } | null {
  if (!evidence) return null;
  const { start, end } = evidence;
  if (!source || start === undefined || end === undefined) {
    return { runs: [{ text: evidence.quote, hit: true }], found: false };
  }
  const from = Math.max(0, start - CONTEXT);
  const to = Math.min(source.length, end + CONTEXT);
  const flat = (text: string) => text.replace(/\s+/g, ' ');
  return {
    runs: [
      {
        text: `${from > 0 ? '…' : ''}${flat(source.slice(from, start))}`,
        hit: false,
      },
      { text: flat(source.slice(start, end)), hit: true },
      {
        text: `${flat(source.slice(end, to))}${to < source.length ? '…' : ''}`,
        hit: false,
      },
    ].filter((run) => run.text),
    found: true,
  };
}

/**
 * Whether a row starts ticked: an operation whose evidence wasn't found in
 * its text, or that looks like an issue already stored, starts unticked.
 */
export function startsTicked(op: ChangeOp, hasSource: boolean): boolean {
  if (op.kind === 'createIssue' && op.duplicateOf) return false;
  if (hasSource && op.evidence && op.evidence.start === undefined) return false;
  return true;
}

/** "3 changes", "1 change". */
export const changesCount = (count: number) =>
  `${count} ${count === 1 ? 'change' : 'changes'}`;

/** The Inbox row's line: "Claude Code proposes 3 changes". */
export function changeSetText(set: Pick<ChangeSet, 'source' | 'ops'>): string {
  return `${set.source.label} proposes ${changesCount(set.ops.length)}${set.source.issueKey ? ` from ${set.source.issueKey}` : ''}`;
}

/** The Inbox row's second line: its operations, the first few. */
export function changeSetLine(set: Pick<ChangeSet, 'ops'>): string {
  const shown = set.ops.slice(0, 3).map(opLabel);
  const more = set.ops.length - shown.length;
  return [...shown, ...(more > 0 ? [`${more} more`] : [])].join(' · ');
}

/** What the item says it asks, and what happens if you do nothing. */
export function changeSetNote(source: ChangeSetSource): string {
  const who =
    source.kind === 'mcp'
      ? `An MCP client (${source.label})`
      : source.kind === 'skill'
        ? `The ${quoted(source.label)} skill`
        : source.label;
  return `${who} proposes these changes: nothing is written until you apply them, and applying is one undo step.`;
}

/** The chat's answer for a skill whose result is a change set. */
export function changeSetAnswer(result: ProposeResult): string {
  const { ops } = result;
  const lines: string[] = [];
  if (result.id) {
    lines.push(
      `Proposed ${changesCount(result.count)} for review in Inbox:`,
      '',
      ...ops.map((op) => `- ${opLabel(op)}`),
    );
  } else {
    lines.push('Found nothing to change.');
  }
  if (result.rejected.length > 0) {
    lines.push(
      '',
      `Left out ${result.rejected.length}:`,
      ...result.rejected.slice(0, 5).map((r) => `- ${r.reason}`),
    );
  }
  return lines.join('\n');
}
