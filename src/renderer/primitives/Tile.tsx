import type { ReactNode } from 'react';
import type { SideRowDrag } from './SideRow';
import { testAttrs, type TestId } from './testId';
import styles from './Tile.module.css';

interface TileProps {
  testId?: TestId;
  selected?: boolean;
  /** Keyboard cursor, shown while the column has focus. */
  focused?: boolean;
  /** Drag and drop: a card dragged to another board column. */
  drag?: SideRowDrag;
  children: ReactNode;
}

/** A board card's surface: raised card tone, 7px radius, accent ring on hover. */
export function Tile({ testId, selected, focused, drag, children }: TileProps) {
  const className = [
    styles.tile,
    selected && styles.selected,
    focused && styles.focused,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div {...testAttrs(testId, 'tile')} className={className} {...drag}>
      {children}
    </div>
  );
}
