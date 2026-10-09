import type { ReactNode } from 'react';
import styles from './Tile.module.css';

interface TileProps {
  selected?: boolean;
  /** Keyboard cursor, shown while the column has focus. */
  focused?: boolean;
  children: ReactNode;
}

/** A board card's surface: raised card tone, 7px radius, accent ring on hover. */
export function Tile({ selected, focused, children }: TileProps) {
  const className = [
    styles.tile,
    selected && styles.selected,
    focused && styles.focused,
  ]
    .filter(Boolean)
    .join(' ');
  return <div className={className}>{children}</div>;
}
