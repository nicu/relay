import type { ReactNode, Ref } from 'react';
import styles from './SpotlightLayout.module.css';

/**
 * The spotlight's window: the palette at the top (measured through
 * `paletteRef`, so the window can follow its height). A press on any space
 * left around it is `onPressOutside`.
 */
export function SpotlightLayout({
  palette,
  paletteRef,
  onPressOutside,
}: {
  palette: ReactNode;
  paletteRef: Ref<HTMLDivElement>;
  onPressOutside: () => void;
}) {
  return (
    <div
      data-testid="spotlight"
      className={styles.window}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onPressOutside();
      }}
    >
      <div
        data-testid="spotlight-palette"
        ref={paletteRef}
        className={styles.palette}
      >
        {palette}
      </div>
    </div>
  );
}
