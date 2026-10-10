import type { KeyboardEvent, PointerEvent } from 'react';
import styles from './ResizeHandle.module.css';

interface ResizeHandleProps {
  label: string;
  /** Current size and its bounds, in px, for assistive tech. */
  value: number;
  min: number;
  max: number;
  /** Being dragged: keeps the line drawn while the pointer wanders. */
  active?: boolean;
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onDoubleClick: () => void;
}

/** A vertical drag edge between two regions: a hit area that shows a line on hover. */
export function ResizeHandle({
  label,
  value,
  min,
  max,
  active = false,
  onPointerDown,
  onKeyDown,
  onDoubleClick,
}: ResizeHandleProps) {
  return (
    <div
      className={active ? `${styles.handle} ${styles.active}` : styles.handle}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={onDoubleClick}
    />
  );
}
