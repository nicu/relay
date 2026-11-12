import { useEffect, useRef } from 'react';
import {
  changeSetNote,
  changeSetText,
  changesCount,
} from '../../shared/change-sets/text';
import { useChangeSetReview } from '../hooks/useChangeSetReview';
import { useReviewQueue } from '../hooks/useReviewQueue';
import { ChangeSetDialogPresenter } from '../presenters/ChangeSetDialogPresenter';
import { McpRequestReviewContainer } from './McpRequestReviewContainer';

/**
 * What the review dialog shows (`changes.review`): a change set or an MCP
 * request, by id.
 */
export interface ChangeSetReviewRequest {
  id: string;
  /**
   * Opened on the oldest (the sidebar's review count, ⌘K): after each decision it steps
   * to the next waiting. Opened on one (a skill run here, an undo): it
   * closes.
   */
  queue: boolean;
  /** Those this dialog already decided, while the lists may not say so yet. */
  decided?: readonly string[];
}

/**
 * The review dialog (docs/plans/change-sets.md): what was asked for, while
 * it waits, oldest first among both kinds. A change set is ticked, edited
 * and decided through `changes.apply` / `changes.dismiss` with its id; an
 * MCP request is approved or denied (McpRequestReviewContainer). One
 * decided elsewhere closes it.
 */
export function ChangeSetReviewContainer({
  request,
  onStep,
  onClose,
}: {
  request: ChangeSetReviewRequest;
  /** Shows the next one waiting; `decided`: those decided so far. */
  onStep: (id: string, decided: string[]) => void;
  onClose: () => void;
}) {
  const queue = useReviewQueue();
  // Those decided here are gone, though the lists may still hold them.
  const items = queue.items.filter((i) => !request.decided?.includes(i.id));
  const index = items.findIndex((i) => i.id === request.id);
  const item = index >= 0 ? items[index] : undefined;
  const set = item?.kind === 'changes' ? item.set : undefined;

  const decide = (id: string) => {
    const decided = [...(request.decided ?? []), id];
    const next = request.queue ? items.find((i) => i.id !== id) : undefined;
    if (next) onStep(next.id, decided);
    else onClose();
  };
  const review = useChangeSetReview(set, decide);

  // Shown, then no longer waiting (decided in another window): closes.
  // Not shown yet (just proposed, or put back by an undo): waits for it.
  const seen = useRef(false);
  if (item) seen.current = true;
  const close = useRef(onClose);
  close.current = onClose;
  const gone = seen.current && !item && queue.ready;
  useEffect(() => {
    if (gone) close.current();
  }, [gone]);

  const meta = items.length > 1 ? `${index + 1} of ${items.length}` : undefined;
  if (item?.kind === 'request') {
    return (
      <McpRequestReviewContainer
        request={item.request}
        meta={meta}
        onDecided={decide}
        onClose={onClose}
      />
    );
  }
  if (!set || !review) return null;
  return (
    <ChangeSetDialogPresenter
      title={changeSetText(set)}
      meta={meta}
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
