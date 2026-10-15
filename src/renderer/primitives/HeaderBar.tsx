import type { ReactNode, Ref } from 'react';
import styles from './HeaderBar.module.css';

/**
 * A view's 40px header strip with a hairline under it. `dense`: the detail
 * panel's row (tighter gaps, never wraps). `sheet`: a modal sheet's taller
 * title row. `barRef`: for a container that measures it. `actions`: the
 * row's trailing cluster, pushed to the end: tool buttons close together, or
 * with `controls` labelled buttons and switches spaced like the row's items.
 */
export function HeaderBar({
  dense,
  sheet,
  barRef,
  actions,
  controls,
  children,
}: {
  dense?: boolean;
  sheet?: boolean;
  barRef?: Ref<HTMLDivElement>;
  actions?: ReactNode;
  controls?: boolean;
  children: ReactNode;
}) {
  const className = [styles.bar, dense && styles.dense, sheet && styles.sheet]
    .filter(Boolean)
    .join(' ');
  return (
    <div ref={barRef} className={className}>
      {children}
      {actions && (
        <span
          className={[styles.actions, controls && styles.controls]
            .filter(Boolean)
            .join(' ')}
        >
          {actions}
        </span>
      )}
    </div>
  );
}
