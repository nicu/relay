import type { ReactNode } from 'react';
import { Text } from './Text';
import { type TestId } from './testId';
import styles from './NavHeading.module.css';

/**
 * A group's title in a navigation column, inset like its rows: `sm` over the
 * sidebar's epics, `md` over the Settings sections. `className` places it
 * (margins) and never sets its size.
 */
export function NavHeading({
  testId,
  size,
  className,
  children,
}: {
  testId?: TestId;
  size: 'sm' | 'md';
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={[styles.heading, styles[size], className]
        .filter(Boolean)
        .join(' ')}
    >
      <Text testId={testId} variant="sideHeading">
        {children}
      </Text>
    </span>
  );
}
