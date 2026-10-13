import type { ReactNode } from 'react';
import styles from './KeyStrip.module.css';

/**
 * A quiet strip of keyboard shortcuts; scrolls sideways when narrow. `list`:
 * under a list. `palette`: the ⌘K / ⌘P footer, on the palette's surface.
 */
export function KeyStrip({
  variant = 'list',
  children,
}: {
  variant?: 'list' | 'palette';
  children: ReactNode;
}) {
  return (
    <div
      className={
        variant === 'palette'
          ? `${styles.strip} ${styles.palette}`
          : styles.strip
      }
    >
      {children}
    </div>
  );
}
