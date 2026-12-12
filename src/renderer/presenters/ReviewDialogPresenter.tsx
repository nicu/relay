import type { KeyboardEvent, ReactNode } from 'react';
import { Button, Dialog, Text } from '../primitives';
import styles from './ReviewDialogPresenter.module.css';

/** One of the review's two decisions. */
interface ReviewDecision {
  testId: string;
  label: string;
  onClick: () => void;
}

/**
 * The review dialog's frame, whatever waits in it (a change set, an MCP
 * request): its title and place among those waiting, who asks and that
 * nothing is written before, what it would do (`children`), then the
 * decline and the primary decision. ↵ takes the primary one, from the body
 * too (a paragraph keeps it, ⌘↵ there); Esc or × closes, deciding nothing.
 */
export function ReviewDialogPresenter({
  testId,
  title,
  heading,
  meta,
  note,
  noteTestId,
  decline,
  accept,
  onClose,
  children,
}: {
  testId: string;
  title: string;
  /** The title with its issue keys drawn (`KeyedTextContainer`). */
  heading?: ReactNode;
  /** Where it stands among those waiting: "1 of 3". */
  meta?: string;
  /** Who asks, and that nothing is written until accepted. */
  note: string;
  noteTestId: string;
  decline: ReviewDecision;
  accept: ReviewDecision & { enabled: boolean; shortcut: string };
  onClose: () => void;
  children: ReactNode;
}) {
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
    if (accept.enabled) accept.onClick();
  };
  return (
    <Dialog
      testId={testId}
      title={title}
      heading={heading}
      meta={meta}
      closable
      onDismiss={onClose}
      footer={
        <>
          <Button
            testId={decline.testId}
            variant="flat"
            onClick={decline.onClick}
          >
            {decline.label}
          </Button>
          <Button
            testId={accept.testId}
            variant="primary"
            disabled={!accept.enabled}
            shortcut={accept.shortcut}
            onClick={accept.onClick}
          >
            {accept.label}
          </Button>
        </>
      }
    >
      <div className={styles.body} onKeyDown={onKeyDown}>
        <Text testId={noteTestId} variant="detailMuted">
          {note}
        </Text>
        {children}
      </div>
    </Dialog>
  );
}
