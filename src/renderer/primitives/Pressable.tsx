import type { ReactNode } from 'react';
import styles from './Pressable.module.css';

/**
 * A bare button: no border, background or padding of its own, so its content
 * draws it (a day header, a breadcrumb, `+3 more`). `className` arranges it
 * (flex, gap, padding from tokens), and wins over the reset. Keyboard focus
 * shows the app's ring. `isolate` keeps the press from reaching the row or
 * grid under it (which would select or start a drag).
 */
export function Pressable({
  className,
  title,
  isolate = false,
  onClick,
  children,
}: {
  className?: string;
  title?: string;
  isolate?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={
        className ? `${styles.pressable} ${className}` : styles.pressable
      }
      title={title}
      onMouseDown={isolate ? (event) => event.stopPropagation() : undefined}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
