import type { KeyboardEvent } from 'react';
import { Button, Dialog, Text } from '../primitives';
import type { ChangeSetRowView } from '../view-models/changeSetReview';
import { ChangeSetReviewPresenter } from './ChangeSetReviewPresenter';
import styles from './ChangeSetDialogPresenter.module.css';

/**
 * Proposed changes to review, in a dialog of their own: who proposes them
 * and that nothing is written before, the review (rows, ticks, edits,
 * quotes), then Dismiss and Apply N changes. Tab steps through the rows,
 * Space ticks one, ↵ applies (a comment's box keeps it, ⌘↵ there); Esc or
 * × closes, deciding nothing.
 */
export function ChangeSetDialogPresenter({
  title,
  meta,
  note,
  rows,
  rejected,
  error,
  applyLabel,
  canApply,
  applyShortcut,
  onToggle,
  onEdit,
  onApply,
  onDismiss,
  onClose,
}: {
  /** "Extract tickets proposes 3 changes from PAY-12". */
  title: string;
  /** Where it stands among those waiting: "1 of 3". */
  meta?: string;
  /** Who proposes them, and that nothing is written until applied. */
  note: string;
  rows: ChangeSetRowView[];
  rejected: string[];
  error?: string;
  /** "Apply 2 changes". */
  applyLabel: string;
  canApply: boolean;
  applyShortcut: string;
  onToggle: (id: string) => void;
  onEdit: (id: string, text: string) => void;
  onApply: () => void;
  onDismiss: () => void;
  onClose: () => void;
}) {
  // Enter applies, as the primary button would, from a row too (Space
  // ticks it); a paragraph keeps it (⌘↵ there).
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    if (event.shiftKey || event.altKey) return;
    const target = event.target;
    if (
      target instanceof HTMLTextAreaElement &&
      !(event.metaKey || event.ctrlKey)
    )
      return;
    event.preventDefault();
    if (canApply) onApply();
  };
  return (
    <Dialog
      testId="change-set-dialog"
      title={title}
      meta={meta}
      closable
      onDismiss={onClose}
      footer={
        <>
          <Button
            testId="change-set-dismiss"
            variant="flat"
            onClick={onDismiss}
          >
            Dismiss
          </Button>
          <Button
            testId="change-set-apply"
            variant="primary"
            disabled={!canApply}
            shortcut={applyShortcut}
            onClick={onApply}
          >
            {applyLabel}
          </Button>
        </>
      }
    >
      <div className={styles.body} onKeyDown={onKeyDown}>
        <Text testId="change-set-note" variant="detailMuted">
          {note}
        </Text>
        <ChangeSetReviewPresenter
          rows={rows}
          rejected={rejected}
          onToggle={onToggle}
          onEdit={onEdit}
          error={error}
        />
      </div>
    </Dialog>
  );
}
