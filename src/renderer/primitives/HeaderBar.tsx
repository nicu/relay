import type { ReactNode, Ref } from 'react';
import styles from './HeaderBar.module.css';

/**
 * A view's 40px header strip with a hairline under it. `dense`: the detail
 * panel's row (tighter gaps, never wraps). `sheet`: a modal sheet's taller
 * title row. `barRef`: for a container that measures it.
 */
export function HeaderBar({
  dense,
  sheet,
  barRef,
  children,
}: {
  dense?: boolean;
  sheet?: boolean;
  barRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  const className = [styles.bar, dense && styles.dense, sheet && styles.sheet]
    .filter(Boolean)
    .join(' ');
  return (
    <div ref={barRef} className={className}>
      {children}
    </div>
  );
}
