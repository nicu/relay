import type { CSSProperties, ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './FloatWindow.module.css';

/**
 * A window over the page (the floating chat): the popover's surface and
 * shadow, rounded, its content clipped. `className` places it (a Layout's);
 * `offset` moves it from there, dragged by its header.
 */
export function FloatWindow({
  testId,
  label,
  className,
  offset,
  children,
}: {
  testId?: TestId;
  label: string;
  className?: string;
  offset?: { x: number; y: number };
  children: ReactNode;
}) {
  const style = offset
    ? ({ translate: `${offset.x}px ${offset.y}px` } as CSSProperties)
    : undefined;
  return (
    <section
      {...testAttrs(testId, 'float-window', label)}
      className={className ? `${styles.window} ${className}` : styles.window}
      style={style}
      aria-label={label}
    >
      {children}
    </section>
  );
}
