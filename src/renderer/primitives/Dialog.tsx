import { useEffect, useRef, type ReactNode } from 'react';
import { holdFocus } from './focusReturn';
import { Icon } from './Icon';
import { floatingLayerOf } from './Floating';
import { Overlay } from './Overlay';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './Dialog.module.css';

interface DialogProps {
  testId?: TestId;
  title: string;
  /**
   * The title as drawn, when it names issues (`KeyedTextContainer`: their
   * keys as keys are drawn); `title` stays its name and label.
   */
  heading?: ReactNode;
  /**
   * What it's about, after the title: an issue's key with its type's icon
   * (`IssueSubjectContainer`), never a key spelled into the title.
   */
  subject?: ReactNode;
  /** Quiet text after the title (a file name, a count). */
  meta?: string;
  /** The meta is a figure (a size): drawn in the mono face. */
  metaMono?: boolean;
  /** A × in the header that dismisses it. */
  closable?: boolean;
  /** In the middle of the window, not near the top (a tall dialog). */
  centered?: boolean;
  /** No header bar: a larger title leading straight into the content. */
  open?: boolean;
  /** Buttons at the bottom right. */
  footer?: ReactNode;
  onDismiss: () => void;
  children: ReactNode;
}

/** A modal sheet over the window: title, scrolling body, footer of buttons. Esc closes. */
export function Dialog({
  testId,
  title,
  heading,
  subject,
  meta,
  metaMono = false,
  closable = false,
  centered = false,
  open = false,
  footer,
  onDismiss,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    const back = holdFocus();
    // The control that asks for it, else the first in the body or footer;
    // the header's × is skipped.
    (
      ref.current?.querySelector<HTMLElement>('[data-autofocus]') ??
      ref.current?.querySelector<HTMLElement>('button:not([data-close]), input')
    )?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // A float over the dialog (a menu, a picker) closes first.
      if (floatingLayerOf(event.target)) return;
      if (ref.current?.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss.current();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      back();
    };
  }, []);

  const target = testId ?? deriveTestId('dialog', title);
  return (
    <Overlay
      testId={target}
      level="dialog"
      label={title}
      panelRef={ref}
      className={[
        styles.dialog,
        centered && styles.centered,
        open && styles.open,
      ]
        .filter(Boolean)
        .join(' ')}
      onDismiss={onDismiss}
    >
      <div className={styles.header}>
        <span
          {...testAttrs(testPart(target, 'title'))}
          className={styles.title}
        >
          {heading ?? title}
        </span>
        {subject}
        {meta && (
          <span
            {...testAttrs(testPart(target, 'meta'))}
            className={metaMono ? `${styles.meta} ${styles.mono}` : styles.meta}
          >
            {meta}
          </span>
        )}
        {closable && (
          <button
            {...testAttrs(testPart(target, 'close'))}
            type="button"
            data-close
            className={styles.close}
            aria-label="Close"
            data-tooltip="Close"
            onClick={onDismiss}
          >
            <Icon name="close" size="sm" />
          </button>
        )}
      </div>
      <div className={styles.body}>{children}</div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </Overlay>
  );
}
