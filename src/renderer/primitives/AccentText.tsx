import type { ReactNode } from 'react';
import styles from './AccentText.module.css';

/**
 * Words in the accent ink ("waiting for you"); a text-link button when it
 * acts (a chat divider's `Show`, `Restore`, `Retry`), underlined on hover.
 * `medium`: in the medium weight.
 */
export function AccentText({
  medium,
  onClick,
  children,
}: {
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
    <button type="button" className={className} onClick={onClick}>
      {children}
    </button>
  ) : (
    <span className={className}>{children}</span>
  );
}
