import type { ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './FloatWindow.module.css';

/**
 * A window over the page (the floating chat): the popover's surface and
 * shadow, rounded, its content clipped. `className` places it (a Layout's).
 */
export function FloatWindow({
  testId,
  label,
  className,
  children,
}: {
  testId?: TestId;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      {...testAttrs(testId, 'float-window', label)}
      className={className ? `${styles.window} ${className}` : styles.window}
      aria-label={label}
    >
      {children}
    </section>
  );
}
