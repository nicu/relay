import { useEffect, useRef } from 'react';
import {
  changeSetNote,
  changeSetText,
  changesCount,
} from '../../shared/change-sets/text';
import { usePendingChangeSets } from '../data/useChangeSets';
import { useChangeSetReview } from '../hooks/useChangeSetReview';
import { ChangeSetDialogPresenter } from '../presenters/ChangeSetDialogPresenter';

/** Which set the review dialog shows (`changes.review`). */
export interface ChangeSetReviewRequest {
  id: string;
  /**
   * Opened on the oldest (the title bar, ⌘K): after each decision it steps
   * to the next waiting set. Opened on one set (a skill run here, an undo):
   * it closes.
   */
  queue: boolean;
  /** Sets this dialog already decided, while the list may not say so yet. */
  decided?: readonly string[];
}

/**
 * The review dialog (docs/plans/change-sets.md): the set asked for, while it
 * waits, ticked, edited and decided through `changes.apply` /
 * `changes.dismiss` with its id. A set decided elsewhere closes it.
 */
export function ChangeSetReviewContainer({
  request,
  onStep,
  onClose,
}: {
  request: ChangeSetReviewRequest;
  /** Shows the next waiting set; `decided`: those decided so far. */
  onStep: (id: string, decided: string[]) => void;
  onClose: () => void;
}) {
  const pending = usePendingChangeSets();
  // Those decided here are gone, though the list may still hold them.
  const sets = (pending.data ?? []).filter(
    (s) => !request.decided?.includes(s.id),
  );
  const index = sets.findIndex((s) => s.id === request.id);
  const set = index >= 0 ? sets[index] : undefined;

  const review = useChangeSetReview(set, (id) => {
    const decided = [...(request.decided ?? []), id];
    const next = request.queue ? sets.find((s) => s.id !== id) : undefined;
    if (next) onStep(next.id, decided);
    else onClose();
  });

  // Shown, then no longer waiting (decided in another window): closes.
  // Not shown yet (just proposed, or put back by an undo): waits for it.
  const seen = useRef(false);
  if (set) seen.current = true;
  const close = useRef(onClose);
  close.current = onClose;
  const gone = seen.current && !set && pending.status === 'ready';
  useEffect(() => {
    if (gone) close.current();
  }, [gone]);

  if (!set || !review) return null;
  return (
    <ChangeSetDialogPresenter
      title={changeSetText(set)}
      meta={sets.length > 1 ? `${index + 1} of ${sets.length}` : undefined}
      note={changeSetNote(set.source)}
      rows={review.rows}
      rejected={review.rejected}
      error={review.error}
      applyLabel={`Apply ${changesCount(review.chosen)}`}
      canApply={review.chosen > 0}
      applyShortcut="↵"
      onToggle={review.toggle}
      onEdit={review.edit}
      onApply={review.apply}
      onDismiss={review.dismiss}
      onClose={onClose}
    />
  );
}
