import { Icon } from './Icon';
import styles from './Toast.module.css';

/**
 * A transient message on the pop surface with at most one action. Announced
 * politely; its buttons never take focus from where the user is working.
 * With `onDismiss` it stays until closed: its message wraps, whole, and ×
 * closes it.
 */
export function Toast({
  message,
  actionLabel,
  shortcut,
  onAction,
  onDismiss,
}: {
  message: string;
  actionLabel?: string;
  /** Hint after the action (`⌘Z`). */
  shortcut?: string;
  onAction?: () => void;
  onDismiss?: () => void;
}) {
  return (
    <div
      className={`${styles.toast}${onDismiss ? ` ${styles.sticky}` : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className={styles.message}>{message}</span>
      {actionLabel && onAction && (
        <button
          type="button"
          className={styles.action}
          tabIndex={-1}
          // Keep focus (and the list's keyboard cursor) where it was.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onAction}
        >
          {actionLabel}
          {shortcut && <kbd className={styles.shortcut}>{shortcut}</kbd>}
        </button>
      )}
      {onDismiss && (
        <button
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
