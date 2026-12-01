import type { MouseEvent, ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './Pressable.module.css';

/** A menu's place: the pointer's, or under the element from the keyboard. */
export function openMenuAt(
  event: MouseEvent<HTMLElement>,
  onMenu: (at: { x: number; y: number }) => void,
) {
  event.preventDefault();
  event.stopPropagation();
  const fromKeyboard = event.detail === 0 && event.clientX === 0;
  const box = event.currentTarget.getBoundingClientRect();
  onMenu(
    fromKeyboard
      ? { x: box.left, y: box.bottom }
      : { x: event.clientX, y: event.clientY },
  );
}

/**
 * A bare button: no border, background or padding of its own, so its content
 * draws it (a day header, a breadcrumb, `+3 more`). `className` arranges it
 * (flex, gap, padding from tokens), and wins over the reset. Keyboard focus
 * shows the app's ring. `isolate` keeps the press from reaching the row or
 * grid under it (which would select or start a drag). `onMenu` opens its
 * menu: right-click, the Menu key or ⇧F10 (then under it).
 */
export function Pressable({
  testId,
  className,
  title,
  isolate = false,
  expanded,
  onClick,
  onMenu,
  children,
}: {
  testId?: TestId;
  className?: string;
  title?: string;
  isolate?: boolean;
  /** It shows and hides something (`aria-expanded`). */
  expanded?: boolean;
  onClick: () => void;
  onMenu?: (at: { x: number; y: number }) => void;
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
      onContextMenu={onMenu && ((event) => openMenuAt(event, onMenu))}
    >
      {children}
    </button>
  );
}
