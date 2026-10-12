import type { KeyboardEvent, MouseEvent, ReactNode, Ref } from 'react';
import styles from './EventBlock.module.css';

interface EventBlockProps {
  /** Accent bar on the left. */
  unread: boolean;
  /** Its menu is open: keep it highlighted. */
  active?: boolean;
  /** Drawn quieter (a hidden change). */
  dim?: boolean;
  /** Shown on hover or keyboard focus (the ⋯ menu button). */
  action?: ReactNode;
  /** Accessible name when focused. */
  label?: string;
  onContextMenu?: (event: MouseEvent<HTMLElement>) => void;
  /** Focused: ⇧F10 and the Menu key open its menu. */
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
  /** The block's element, to scroll to it. */
  blockRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}

/** One entry in "What happened": focusable, with an unread bar and a hover action. */
export function EventBlock({
  unread,
  active,
  dim,
  action,
  label,
  onContextMenu,
  onKeyDown,
  blockRef,
  children,
}: EventBlockProps) {
  const className = [
    styles.event,
    unread && styles.unread,
    active && styles.active,
    dim && styles.dim,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      ref={blockRef}
      className={className}
      tabIndex={0}
      aria-label={label}
      aria-haspopup="menu"
      onContextMenu={onContextMenu}
      onKeyDown={onKeyDown}
    >
      <div className={styles.content}>{children}</div>
      {action && <span className={styles.action}>{action}</span>}
    </div>
  );
}
