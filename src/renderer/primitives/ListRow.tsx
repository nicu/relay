import type { ReactNode } from 'react';
import styles from './ListRow.module.css';

interface ListRowProps {
  /** `item`: a 38px issue row. `group`: a 34px group header on the region tone. */
  tone?: 'item' | 'group';
  selected?: boolean;
  /** Keyboard cursor, shown while the list has focus. */
  focused?: boolean;
  children: ReactNode;
}

/** The surface of one row in a virtual list or tree. Fills its slot. */
export function ListRow({
  tone = 'item',
  selected,
  focused,
  children,
}: ListRowProps) {
  const className = [
    styles.row,
    styles[tone],
    selected && styles.selected,
    focused && styles.focused,
  ]
    .filter(Boolean)
    .join(' ');
  return <div className={className}>{children}</div>;
}
