import { Icon } from './Icon';
import { ProportionBar } from './ProportionBar';
import { Spinner } from './Spinner';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './Toast.module.css';

/**
 * A transient message on the pop surface with at most one action. Announced
 * politely; its buttons never take focus from where the user is working.
 * With `onDismiss` it stays until closed: its message wraps, whole, and ×
 * closes it.
 */
export function Toast({
  testId,
  message,
  actionLabel,
  shortcut,
  onAction,
  onDismiss,
  progress,
}: {
  testId?: TestId;
  message: string;
  /**
   * Work going on (a plugin's long command): `done` of `total` as a bar,
   * else a spinner, before the message.
   */
  progress?: { done?: number; total?: number };
  actionLabel?: string;
  /** Hint after the action (`⌘Z`). */
  shortcut?: string;
  onAction?: () => void;
  onDismiss?: () => void;
}) {
  const target = testId ?? 'toast';
  return (
    <div
      {...testAttrs(target)}
      className={`${styles.toast}${onDismiss ? ` ${styles.sticky}` : ''}`}
      role="status"
      aria-live="polite"
    >
      {progress &&
        (progress.total ? (
          <span className={styles.progress}>
            <ProportionBar
              testId={testPart(target, 'progress')}
              label={`${progress.done ?? 0} of ${progress.total}`}
              segments={[
                {
                  key: 'done',
                  tone: 'sel',
                  fraction: (progress.done ?? 0) / progress.total,
                },
              ]}
            />
          </span>
        ) : (
          <Spinner
            testId={testPart(target, 'progress')}
            label={message}
            quiet
          />
        ))}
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
          {shortcut && <kbd className={styles.shortcut}>{shortcut}</kbd>}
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
