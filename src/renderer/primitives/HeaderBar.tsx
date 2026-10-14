import type { ReactNode, Ref } from 'react';
import styles from './HeaderBar.module.css';

/**
 * A view's 40px header strip with a hairline under it. `dense`: the detail
 * panel's row (tighter gaps, never wraps). `sheet`: a modal sheet's taller
 * title row. `barRef`: for a container that measures it. `actions`: the
 * row's trailing cluster of tool buttons, pushed to the end.
 */
export function HeaderBar({
  dense,
  sheet,
  barRef,
  actions,
  children,
}: {
  dense?: boolean;
  sheet?: boolean;
  barRef?: Ref<HTMLDivElement>;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const className = [styles.bar, dense && styles.dense, sheet && styles.sheet]
    .filter(Boolean)
    .join(' ');
  return (
    <div ref={barRef} className={className}>
      {children}
      {actions && <span className={styles.actions}>{actions}</span>}
    </div>
  );
}
