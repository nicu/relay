import { useEffect, useRef, type ReactNode } from 'react';
import styles from './Dialog.module.css';

interface DialogProps {
  title: string;
  /** Quiet text after the title (a file name, a count). */
  meta?: string;
  /** Buttons at the bottom right. */
  footer?: ReactNode;
  onDismiss: () => void;
  children: ReactNode;
}

/** A modal sheet over the window: title, scrolling body, footer of buttons. Esc closes. */
export function Dialog({
  title,
  meta,
  footer,
  onDismiss,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    const back = document.activeElement;
    ref.current?.querySelector<HTMLElement>('button, input')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // A popover open inside the dialog (a picker) closes first.
      if (ref.current?.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss.current();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (back instanceof HTMLElement && back.isConnected) back.focus();
    };
  }, []);

  return (
    <>
      <div className={styles.scrim} onMouseDown={onDismiss} />
      <div
        ref={ref}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className={styles.header}>
          <span className={styles.title}>{title}</span>
          {meta && <span className={styles.meta}>{meta}</span>}
        </div>
        <div className={styles.body}>{children}</div>
        {footer && <div className={styles.footer}>{footer}</div>}
      </div>
    </>
  );
}
