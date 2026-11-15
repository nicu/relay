import type { ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './Pressable.module.css';

/**
 * A bare button: no border, background or padding of its own, so its content
 * draws it (a day header, a breadcrumb, `+3 more`). `className` arranges it
 * (flex, gap, padding from tokens), and wins over the reset. Keyboard focus
 * shows the app's ring. `isolate` keeps the press from reaching the row or
 * grid under it (which would select or start a drag).
 */
export function Pressable({
  testId,
  className,
  title,
  isolate = false,
  expanded,
  onClick,
  children,
}: {
  testId?: TestId;
  className?: string;
  title?: string;
  isolate?: boolean;
  /** It shows and hides something (`aria-expanded`). */
  expanded?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      {...testAttrs(testId, 'button', title ?? children)}
      type="button"
      className={
        className ? `${styles.pressable} ${className}` : styles.pressable
      }
      title={title}
      aria-expanded={expanded}
      onMouseDown={isolate ? (event) => event.stopPropagation() : undefined}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
