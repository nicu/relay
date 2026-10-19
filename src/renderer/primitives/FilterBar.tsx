import type { ReactNode } from 'react';
import styles from './FilterBar.module.css';

/**
 * The strip over a page's issues (the epic's people and the filter in
 * force), in the list's gutters, with a hairline under it, on the page's colour so what scrolls
 * under it stays hidden while it sticks.
 */
export function FilterBar({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.bar} role="toolbar" aria-label={label}>
      {children}
    </div>
  );
}

/** The filter bar's count (`3 of 10 issues`), at its end. */
export function FilterCount({ children }: { children: ReactNode }) {
  return <span className={styles.count}>{children}</span>;
}

/** A short upright line between the bar's groups. */
export function FilterSeparator() {
  return <span className={styles.separator} aria-hidden="true" />;
}
