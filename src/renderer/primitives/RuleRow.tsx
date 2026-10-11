import type { DragEvent, ReactNode } from 'react';
import styles from './RuleRow.module.css';

interface RuleRowProps {
  /** The rule open in the editor. */
  selected?: boolean;
  /** Keyboard cursor, while the list has focus. */
  focused?: boolean;
  /** Being dragged. */
  dragging?: boolean;
  /** A drag would drop it here: a line above or below. */
  drop?: 'before' | 'after' | null;
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave?: () => void;
  onDrop?: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
  children: ReactNode;
}

/** One rule in the Flow → Rules list: at least 44px, a 2px accent bar when open. */
export function RuleRow({
  selected,
  focused,
  dragging,
  drop,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  children,
}: RuleRowProps) {
  const className = [
    styles.row,
    selected && styles.selected,
    focused && !selected && styles.focused,
    dragging && styles.dragging,
    drop === 'before' && styles.dropBefore,
    drop === 'after' && styles.dropAfter,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      className={className}
      draggable={!!onDragStart}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      {children}
    </div>
  );
}
