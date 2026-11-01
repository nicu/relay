import type { ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './KeyStrip.module.css';

/**
 * A quiet strip of keyboard shortcuts; scrolls sideways when narrow. `list`:
 * under a list. `palette`: the ⌘K / ⌘P footer, on the palette's surface.
 */
export function KeyStrip({
  testId,
  variant = 'list',
  children,
}: {
  testId?: TestId;
  variant?: 'list' | 'palette';
  children: ReactNode;
}) {
  return (
    <div
      {...testAttrs(testId, 'key-strip')}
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
