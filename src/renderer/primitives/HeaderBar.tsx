import type { ReactNode } from 'react';
import styles from './HeaderBar.module.css';

/**
 * A view's 40px header strip with a hairline under it. `dense`: the detail
 * panel's row (tighter gaps, never wraps).
 */
export function HeaderBar({
  dense,
  children,
}: {
  dense?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={dense ? `${styles.bar} ${styles.dense}` : styles.bar}>
      {children}
    </div>
  );
}
