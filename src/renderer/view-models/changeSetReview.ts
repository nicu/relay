// A change set's review sheet as rows: each operation's line, whether it's
// ticked, the text the user may edit and its evidence in context; then
// what the checker turned down, greyed. Pure, from the set and the review's
// own state (ticks and edits, `useChangeSetReview`).

import { storedOps } from '../../shared/change-sets/normalize';
import type {
  ChangeOp,
  ChangeSet,
  RejectedOp,
} from '../../shared/change-sets/model';
import {
  evidenceRuns,
  opIssueKey,
  opLabel,
  opText,
  startsTicked,
} from '../../shared/change-sets/text';

export interface ChangeSetReviewState {
  /** Ops ticked off (left out); the rest are as they started. */
  toggled: ReadonlySet<string>;
  /** Text edited, by op id. */
  edits: Readonly<Record<string, string>>;
}

export interface ChangeSetRowView {
  id: string;
  /** "Comment on PAY-12". */
  label: string;
  /** The issue it stands under; none for a new issue. */
  issueKey?: string;
  /** What kind of change, a word: comment, new issue, field, link. */
  kind: string;
  checked: boolean;
  /** The text to edit, and its field's label; none: nothing to edit. */
  text?: { label: string; value: string; multiline: boolean };
  evidence?: { runs: { text: string; hit: boolean }[]; missing: boolean };
  /** A line under it: a likely duplicate, a quote not in the text. */
  note?: string;
}

const KIND_WORDS: Record<ChangeOp['kind'], string> = {
  createIssue: 'new issue',
  comment: 'comment',
  setField: 'field',
  link: 'link',
  addKnowledge: 'note',
  addDecision: 'decision',
};

const TEXT_LABELS: Record<ChangeOp['kind'], string> = {
  createIssue: 'Title',
  comment: 'Comment',
  setField: 'Value',
  link: '',
  addKnowledge: 'Note',
  addDecision: 'Decision',
};

export const isChecked = (
  op: ChangeOp,
  set: Pick<ChangeSet, 'sourceText'>,
  state: ChangeSetReviewState,
) => startsTicked(op, !!set.sourceText) !== state.toggled.has(op.id);

function noteOf(op: ChangeOp, missing: boolean): string | undefined {
  if (op.kind === 'createIssue' && op.duplicateOf) {
    return `Looks like ${op.duplicateOf.key}: ${op.duplicateOf.summary}`;
  }
  if (missing) return 'Its quote isn’t in the text.';
  return op.why;
}

export function changeSetRows(
  set: ChangeSet,
  state: ChangeSetReviewState,
): ChangeSetRowView[] {
  return set.ops.map((op) => {
    const text = opText(op);
    const shown = evidenceRuns(set.sourceText, op.evidence);
    const missing = !!set.sourceText && !!shown && !shown.found;
    const issueKey = opIssueKey(op);
    const note = noteOf(op, missing);
    return {
      id: op.id,
      label: opLabel(op),
      ...(issueKey ? { issueKey } : {}),
      kind: KIND_WORDS[op.kind],
      checked: isChecked(op, set, state),
      ...(text !== null
        ? {
            text: {
              label: TEXT_LABELS[op.kind],
              value: state.edits[op.id] ?? text,
              multiline:
                op.kind === 'comment' ||
                op.kind === 'addKnowledge' ||
                op.kind === 'addDecision',
            },
          }
        : {}),
      ...(shown ? { evidence: { runs: shown.runs, missing } } : {}),
      ...(note ? { note } : {}),
    };
  });
}

/** What was turned down when it was proposed, a line each. */
export const rejectedRows = (rejected: readonly RejectedOp[]) =>
  rejected.map(({ op, reason }) => {
    const [read] = storedOps([op]);
    return read ? `${opLabel(read)}: ${reason}` : reason;
  });

/** The ops to apply and their edits, as `changes.apply` takes them. */
export function applyParams(set: ChangeSet, state: ChangeSetReviewState) {
  const opIds = set.ops
    .filter((op) => isChecked(op, set, state))
    .map((op) => op.id);
  const edits = Object.fromEntries(
    Object.entries(state.edits).filter(([id]) => opIds.includes(id)),
  );
  return { id: set.id, opIds, edits };
}
