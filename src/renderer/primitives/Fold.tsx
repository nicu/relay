import type { ReactNode } from 'react';
import { usePresence } from './presence';
import styles from './Fold.module.css';

/**
 * Content under a disclosure that folds away: its height opens from nothing
 * when it's shown and closes before it goes (reduced motion: a short fade).
 * Mounted only while open or closing; first drawn open, it doesn't animate.
 * Its children stack in a column, as they would in the section around it.
 */
export function Fold({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  const { state, mounted, ref } = usePresence<HTMLDivElement>(open);
  if (!mounted) return null;
  return (
    <div
      ref={ref}
      // Closing: out of reach (no clicks, focus or tests finding it).
      inert={state === 'leaving'}
      className={
        state === 'shown' ? styles.fold : `${styles.fold} ${styles[state]}`
      }
    >
      <div className={styles.body}>{children}</div>
    </div>
  );
}
