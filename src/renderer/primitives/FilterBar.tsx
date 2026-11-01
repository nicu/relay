import type { ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './FilterBar.module.css';

/**
 * The strip over a page's issues (the epic's people and the filter in
 * force), in the list's gutters, with a hairline under it, on the page's colour so what scrolls
 * under it stays hidden while it sticks.
 */
export function FilterBar({
  testId,
  label,
  children,
}: {
  testId?: TestId;
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      {...testAttrs(testId, 'filter-bar', label)}
      className={styles.bar}
      role="toolbar"
      aria-label={label}
    >
      {children}
    </div>
  );
}

/** The filter bar's count (`3 of 10 issues`), at its end. */
export function FilterCount({
  testId,
  children,
}: {
  testId?: TestId;
  children: ReactNode;
}) {
  return (
    <span {...testAttrs(testId, 'filter-count')} className={styles.count}>
      {children}
    </span>
  );
}

/** A short upright line between the bar's groups. */
export function FilterSeparator() {
  return <span className={styles.separator} aria-hidden="true" />;
}
