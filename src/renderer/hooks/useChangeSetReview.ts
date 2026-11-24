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
import { runCommand } from './useCommands';
import { errorMessage } from '../../shared/errors';

const EMPTY: ChangeSetReviewState = { toggled: new Set(), edits: {} };

const messageOf = (error: unknown) => cleanIpcError(errorMessage(error));

/**
 * Reviewing the change set its dialog shows (docs/plans/change-sets.md):
 * which operations are ticked and their edited text, kept per set while it
 * shows; Apply runs `changes.apply` with them (one undo step), Dismiss
 * `changes.dismiss`, each with the set's id. `onDecided` follows a
 * decision that went through (the dialog closes, or steps to the next set);
 * one that failed keeps the set, saying why.
 */
export function useChangeSetReview(
  set: ChangeSet | undefined,
  onDecided: (id: string) => void,
) {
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
    const { id } = set;
    runCommand('changes.apply', applyParams(set, state)).then((outcome) => {
      const refused = outcome?.refused ?? [];
      // Nothing written: the set still waits, and says why.
      if (outcome && outcome.applied.length + outcome.unchanged.length === 0) {
        fail(
          new Error(
            refused.map((r) => r.error).join(' · ') ||
              'Nothing could be applied.',
          ),
        );
        return;
      }
      onDecided(id);
      if (refused.length === 0) return;
      void runCommand('app.toast', {
        message: `Applied ${changesCount(outcome?.applied.length ?? 0)}; ${refused.length} couldn’t be: ${refused.map((r) => r.error).join(' · ')}`,
      });
    }, fail);
  };

  const dismiss = () => {
    if (!set) return;
    const { id } = set;
    runCommand('changes.dismiss', { id }).then(() => onDecided(id), fail);
  };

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
