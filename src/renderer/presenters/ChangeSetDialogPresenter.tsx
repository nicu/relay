import type { ReactNode } from 'react';
import type { ChangeSetRowView } from '../view-models/changeSetReview';
import { ChangeSetReviewPresenter } from './ChangeSetReviewPresenter';
import { ReviewDialogPresenter } from './ReviewDialogPresenter';

/**
 * Proposed changes to review, in the review dialog: who proposes them
 * and that nothing is written before, the review (rows, ticks, edits,
 * quotes), then Dismiss and Apply N changes. Tab steps through the rows,
 * Space ticks one, ↵ applies (a comment's box keeps it, ⌘↵ there); Esc or
 * × closes, deciding nothing.
 */
export function ChangeSetDialogPresenter({
  title,
  heading,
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
  /** The title with its issue keys drawn (`KeyedTextContainer`). */
  heading?: ReactNode;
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
  return (
    <ReviewDialogPresenter
      testId="change-set-dialog"
      title={title}
      heading={heading}
      meta={meta}
      note={note}
      noteTestId="change-set-note"
      decline={{
        testId: 'change-set-dismiss',
        label: 'Dismiss',
        onClick: onDismiss,
      }}
      accept={{
        testId: 'change-set-apply',
        label: applyLabel,
        enabled: canApply,
        shortcut: applyShortcut,
        onClick: onApply,
      }}
      onClose={onClose}
    >
      <ChangeSetReviewPresenter
        rows={rows}
        rejected={rejected}
        onToggle={onToggle}
        onEdit={onEdit}
        error={error}
      />
    </ReviewDialogPresenter>
  );
}
