import type { ReactNode, Ref } from 'react';
import styles from './Popover.module.css';

interface PopoverProps {
  label: string;
  /** A strip on the footer tone under the body (Reset · Set as default). */
  footer?: ReactNode;
  popoverRef?: Ref<HTMLDivElement>;
  /** The body without padding: its rows run edge to edge. */
  flush?: boolean;
  /** Wider than a picker (the list of changes not in Jira). */
  wide?: boolean;
  /** As wide as its content, within bounds (a short list of names). */
  fit?: boolean;
  children: ReactNode;
}

/** Floating panel on the pop surface, with a soft shadow and hairline. */
export function Popover({
  label,
  footer,
  popoverRef,
  flush,
  wide,
  fit,
  children,
}: PopoverProps) {
  return (
    <div
      ref={popoverRef}
      className={[styles.popover, wide && styles.wide, fit && styles.fit]
        .filter(Boolean)
        .join(' ')}
      role="dialog"
      aria-label={label}
    >
      <div className={flush ? styles.flush : styles.body}>{children}</div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </div>
  );
}

/**
 * Places a popover just under its anchor, left-aligned, over the content
 * that follows. The anchor is the nearest positioned ancestor (a row's
 * wrapper with `position: relative`).
 */
export function PopoverBelow({
  align = 'start',
  children,
}: {
  /** `end`: right-aligned with the anchor (one at the window's right edge). */
  align?: 'start' | 'end';
  children: ReactNode;
}) {
  return (
    <div
      className={
        align === 'end' ? `${styles.below} ${styles.end}` : styles.below
      }
    >
      {children}
    </div>
  );
}
