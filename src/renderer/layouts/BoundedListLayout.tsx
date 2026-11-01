import type { ReactNode } from 'react';
import styles from './BoundedListLayout.module.css';

/**
 * A virtual list among other content (a rail section, Cleared today): as
 * tall as the rows it shows (`height`, from row tokens), scrolling past
 * that; without a height, the room its parent leaves (a setup step's list).
 * `bleed`: its rows reach into the section's side padding, so a rail item's
 * hover runs past its text.
 */
export function BoundedListLayout({
  height,
  bleed,
  children,
}: {
  height?: number;
  bleed?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      data-testid="bounded-list"
      className={[
        styles.list,
        bleed && styles.bleed,
        height === undefined && styles.fill,
      ]
        .filter(Boolean)
        .join(' ')}
      style={height === undefined ? undefined : { height }}
    >
      {children}
    </div>
  );
}
