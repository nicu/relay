import type { ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './AccentText.module.css';

/**
 * Words in the accent ink ("waiting for you"); a text-link button when it
 * acts (a chat divider's `Show`, `Restore`, `Retry`), underlined on hover.
 * `medium`: in the medium weight.
 */
export function AccentText({
  testId,
  medium,
  onClick,
  children,
}: {
  testId?: TestId;
  medium?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  const className = [
    onClick ? styles.link : styles.accent,
    medium && styles.medium,
  ]
    .filter(Boolean)
    .join(' ');
  return onClick ? (
    <button
      {...testAttrs(testId, 'button', children)}
      type="button"
      className={className}
      onClick={onClick}
    >
      {children}
    </button>
  ) : (
    <span {...testAttrs(testId)} className={className}>
      {children}
    </span>
  );
}
