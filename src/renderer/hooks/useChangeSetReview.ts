import { useState } from 'react';
import type { ChangeSet } from '../../shared/change-sets/model';
import { changesCount } from '../../shared/change-sets/text';
import { cleanIpcError } from '../lib/ipcError';
import {
  applyParams,
  changeSetRows,
  rejectedRows,
  type ChangeSetReviewState,
} from '../view-models/changeSetReview';
import { runCommand, useCommandHandler } from './useCommands';

const EMPTY: ChangeSetReviewState = { toggled: new Set(), edits: {} };

const messageOf = (error: unknown) =>
  cleanIpcError(error instanceof Error ? error.message : String(error));

/**
 * Reviewing the shown change set (docs/plans/change-sets.md): which
 * operations are ticked and their edited text, kept per set while it
 * shows; Apply runs `changes.apply` with them (one undo step), Dismiss
 * `changes.dismiss`. The open item's ⌘K rows (`changes.applyShown`,
 * `changes.dismissShown`) run the same.
 */
export function useChangeSetReview(set: ChangeSet | undefined) {
  const [review, setReview] = useState<{
    id: string;
    state: ChangeSetReviewState;
    error?: string;
  } | null>(null);
  const own = review && set && review.id === set.id ? review : null;
  const state = own?.state ?? EMPTY;

  const update = (
    change: (state: ChangeSetReviewState) => ChangeSetReviewState,
  ) => {
    if (!set) return;
    setReview({ id: set.id, state: change(state) });
  };

  const fail = (error: unknown) => {
    if (set) setReview({ id: set.id, state, error: messageOf(error) });
  };

  const apply = () => {
    if (!set) return;
    runCommand('changes.apply', applyParams(set, state)).then((outcome) => {
      if (!outcome || outcome.refused.length === 0) return;
      const refused = outcome.refused.map((r) => r.error).join(' · ');
      void runCommand('app.toast', {
        message: `Applied ${changesCount(outcome.applied.length)}; ${outcome.refused.length} couldn’t be: ${refused}`,
      });
    }, fail);
  };

  const dismiss = () => {
    if (!set) return;
    runCommand('changes.dismiss', { id: set.id }).catch(fail);
  };

  useCommandHandler('changes.applyShown', apply, !!set);
  useCommandHandler('changes.dismissShown', dismiss, !!set);

  if (!set) return null;
  const rows = changeSetRows(set, state);
  return {
    rows,
    rejected: rejectedRows(set.rejected),
    error: own?.error,
    chosen: rows.filter((row) => row.checked).length,
    toggle: (id: string) =>
      update((now) => {
        const toggled = new Set(now.toggled);
        if (!toggled.delete(id)) toggled.add(id);
        return { ...now, toggled };
      }),
    edit: (id: string, text: string) =>
      update((now) => ({ ...now, edits: { ...now.edits, [id]: text } })),
    apply,
    dismiss,
  };
}

export type ChangeSetReview = NonNullable<
  ReturnType<typeof useChangeSetReview>
>;
