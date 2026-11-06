import type { ReactNode } from 'react';
import { Icon } from './Icon';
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

/**
 * A line under the filter bar, in its gutters and on its colour (it sticks
 * with it): what's wrong with the filter (`error`), or what it's waiting on.
 */
export function FilterBarNote({
  testId,
  tone,
  children,
}: {
  testId?: TestId;
  tone: 'error' | 'info';
  children: ReactNode;
}) {
  return (
    <div
      {...testAttrs(testId, 'filter-bar-note')}
      className={`${styles.note} ${styles[tone]}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <span className={styles.noteIcon}>
        <Icon name={tone === 'error' ? 'warning' : 'info'} size="sm" />
      </span>
      <span className={styles.noteText}>{children}</span>
    </div>
  );
}

/**
 * Code in a note (a JQL query), the part `mark` spans (`[start, end)`)
 * underlined: where it can't be read. An empty span marks the end.
 */
export function FilterBarCode({
  testId,
  text,
  mark,
}: {
  testId?: TestId;
  text: string;
  mark?: { start: number; end: number };
}) {
  if (!mark) {
    return (
      <code {...testAttrs(testId, 'filter-bar-code')} className={styles.code}>
        {text}
      </code>
    );
  }
  const marked = text.slice(mark.start, mark.end);
  return (
    <code {...testAttrs(testId, 'filter-bar-code')} className={styles.code}>
      {text.slice(0, mark.start)}
      <mark className={styles.mark} data-testid="filter-bar-code-mark">
        {marked || '\u00a0'}
      </mark>
      {text.slice(mark.end)}
    </code>
  );
}
