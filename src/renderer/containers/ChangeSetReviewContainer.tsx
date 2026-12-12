import { KeyedTextContainer } from './KeyedTextContainer';
import { useEffect, useRef } from 'react';
import {
  changeSetNote,
  changeSetText,
  changesCount,
} from '../../shared/change-sets/text';
import { bindingLabel } from '../../shared/keymap';
import { useChangeSetReview } from '../hooks/useChangeSetReview';
import { usePlatform } from '../hooks/usePlatform';
import { useReviewQueue } from '../hooks/useReviewQueue';
import { ChangeSetDialogPresenter } from '../presenters/ChangeSetDialogPresenter';
import { McpRequestReviewContainer } from './McpRequestReviewContainer';
import { RuleAskReviewContainer } from './RuleAskReviewContainer';
import type { ChangeSetReviewRequest } from '../view-models/dialogRequests';

/**
 * The review dialog (docs/plans/change-sets.md): what was asked for, while
 * it waits, oldest first among every kind. A change set is ticked, edited
 * and decided through `changes.apply` / `changes.dismiss` with its id; an
 * MCP request is approved or denied (McpRequestReviewContainer); a rule's
 * Jira action approved or dismissed (RuleAskReviewContainer). One decided
 * elsewhere closes it.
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
  const { platform } = usePlatform();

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
  if (item?.kind === 'ask') {
    return (
      <RuleAskReviewContainer
        ask={item.ask}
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
      heading={<KeyedTextContainer text={changeSetText(set)} />}
      meta={meta}
      note={changeSetNote(set.source)}
      rows={review.rows}
      rejected={review.rejected}
      error={review.error}
      applyLabel={`Apply ${changesCount(review.chosen)}`}
      canApply={review.chosen > 0}
      applyShortcut={bindingLabel('Enter', platform)}
      onToggle={review.toggle}
      onEdit={review.edit}
      onApply={review.apply}
      onDismiss={review.dismiss}
      onClose={onClose}
    />
  );
}
