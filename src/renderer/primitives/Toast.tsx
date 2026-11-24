import { useLayoutEffect, useRef } from 'react';
import { Kbd } from './Kbd';
import { Icon } from './Icon';
import { leaveCopy } from './presence';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './Toast.module.css';

/**
 * A transient message on the pop surface with at most one action. Announced
 * politely; its buttons never take focus from where the user is working.
 * With `onDismiss` it stays until closed: its message wraps, whole, and ×
 * closes it. It slides up into place, and fades out where it was once
 * it's taken away or replaced.
 */
export function Toast({
  testId,
  message,
  actionLabel,
  shortcut,
  onAction,
  onDismiss,
}: {
  testId?: TestId;
  message: string;
  actionLabel?: string;
  /** Hint after the action (`⌘Z`). */
  shortcut?: string;
  onAction?: () => void;
  onDismiss?: () => void;
}) {
  const target = testId ?? 'toast';
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    return () => leaveCopy([element], styles.leaving, { pin: true });
  }, []);
  return (
    <div
      {...testAttrs(target)}
      ref={ref}
      className={`${styles.toast}${onDismiss ? ` ${styles.sticky}` : ''}`}
      role="status"
      aria-live="polite"
    >
      <span
        {...testAttrs(testPart(target, 'message'))}
        className={styles.message}
      >
        {message}
      </span>
      {actionLabel && onAction && (
        <button
          {...testAttrs(testPart(target, 'action'))}
          type="button"
          className={styles.action}
          tabIndex={-1}
          // Keep focus (and the list's keyboard cursor) where it was.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onAction}
        >
          {actionLabel}
          {shortcut && <Kbd>{shortcut}</Kbd>}
        </button>
      )}
      {onDismiss && (
        <button
          {...testAttrs(testPart(target, 'close'))}
          type="button"
          className={styles.close}
          aria-label="Close"
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onDismiss}
        >
          <Icon name="close" size="sm" />
        </button>
      )}
    </div>
  );
}
