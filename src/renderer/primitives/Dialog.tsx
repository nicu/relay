import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './Dialog.module.css';

interface DialogProps {
  title: string;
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
  title,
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
    const back = document.activeElement;
    // The first control in the body or footer; the header's × is skipped.
    ref.current
      ?.querySelector<HTMLElement>('button:not([data-close]), input')
      ?.focus();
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
        className={[
          styles.dialog,
          centered && styles.centered,
          open && styles.open,
        ]
          .filter(Boolean)
          .join(' ')}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className={styles.header}>
          <span className={styles.title}>{title}</span>
          {meta && (
            <span
              className={
                metaMono ? `${styles.meta} ${styles.mono}` : styles.meta
              }
            >
              {meta}
            </span>
          )}
          {closable && (
            <button
              type="button"
              data-close
              className={styles.close}
              aria-label="Close"
              title="Close"
              onClick={onDismiss}
            >
              <Icon name="close" size="sm" />
            </button>
          )}
        </div>
        <div className={styles.body}>{children}</div>
        {footer && <div className={styles.footer}>{footer}</div>}
      </div>
    </>
  );
}
