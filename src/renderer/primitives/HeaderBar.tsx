import type { ReactNode } from 'react';
import styles from './HeaderBar.module.css';

/**
 * A view's 40px header strip with a hairline under it. `dense`: the detail
 * panel's row (tighter gaps, never wraps). `sheet`: a modal sheet's taller
 * title row.
 */
export function HeaderBar({
  dense,
  sheet,
  children,
}: {
  dense?: boolean;
  sheet?: boolean;
  children: ReactNode;
}) {
  const className = [styles.bar, dense && styles.dense, sheet && styles.sheet]
    .filter(Boolean)
    .join(' ');
  return <div className={className}>{children}</div>;
}
