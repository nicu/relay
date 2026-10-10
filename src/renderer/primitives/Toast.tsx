import styles from './Toast.module.css';

/**
 * A transient message on the pop surface with at most one action. Announced
 * politely; its button never takes focus from where the user is working.
 */
export function Toast({
  message,
  actionLabel,
  shortcut,
  onAction,
}: {
  message: string;
  actionLabel?: string;
  /** Hint after the action (`⌘Z`). */
  shortcut?: string;
  onAction?: () => void;
}) {
  return (
    <div className={styles.toast} role="status" aria-live="polite">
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
    </div>
  );
}
