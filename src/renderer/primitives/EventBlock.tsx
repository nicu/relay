import type { MouseEvent, ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './EventBlock.module.css';

interface EventBlockProps {
  testId?: TestId;
  /** Accent bar on the left. */
  unread: boolean;
  /** Its menu is open: keep it highlighted. */
  active?: boolean;
  /** Its list's keyboard cursor is on it: highlighted, its action shown. */
  focused?: boolean;
  /** A hairline above it: an entry follows another in its list. */
  separated?: boolean;
  /** Drawn quieter (a hidden change). */
  dim?: boolean;
  /**
   * No background under the cursor or an open menu (a chat, whose turns are
   * cards and bubbles of their own).
   */
  quiet?: boolean;
  /** Shown on hover or with the cursor on it (the ⋯ menu button). */
  action?: ReactNode;
  /** The action always shows, not only on hover (a chat's). */
  actionShown?: boolean;
  /** Accessible name. */
  label?: string;
  onContextMenu?: (event: MouseEvent<HTMLElement>) => void;
  children: ReactNode;
}

/**
 * One entry in a thread or "What happened", a row of a virtual list (which
 * takes the focus and draws its cursor): an unread bar and a hover action.
 */
export function EventBlock({
  testId,
  unread,
  active,
  focused,
  separated,
  dim,
  quiet,
  action,
  actionShown,
  label,
  onContextMenu,
  children,
}: EventBlockProps) {
  const className = [
    styles.event,
    separated && styles.separated,
    unread && styles.unread,
    (active || focused) && !quiet && styles.active,
    dim && styles.dim,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      {...testAttrs(testId, 'event-block')}
      className={className}
      aria-label={label}
      data-focused={focused || undefined}
      onContextMenu={onContextMenu}
    >
      <div className={styles.content}>{children}</div>
      {action && (
        <span
          className={
            actionShown ? `${styles.action} ${styles.shown}` : styles.action
          }
        >
          {action}
        </span>
      )}
    </div>
  );
}
