import type { MouseEvent, ReactNode } from 'react';
import styles from './EventBlock.module.css';

interface EventBlockProps {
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
  /** Shown on hover or with the cursor on it (the ⋯ menu button). */
  action?: ReactNode;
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
  unread,
  active,
  focused,
  separated,
  dim,
  action,
  label,
  onContextMenu,
  children,
}: EventBlockProps) {
  const className = [
    styles.event,
    separated && styles.separated,
    unread && styles.unread,
    (active || focused) && styles.active,
    dim && styles.dim,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={className} aria-label={label} onContextMenu={onContextMenu}>
      <div className={styles.content}>{children}</div>
      {action && <span className={styles.action}>{action}</span>}
    </div>
  );
}
