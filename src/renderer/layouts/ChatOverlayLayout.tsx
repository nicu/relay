import type { ReactNode } from 'react';
import styles from './ChatOverlayLayout.module.css';

/**
 * Over the page and the side panel, above the status bar: the floating
 * chat at the bottom right, at its size or the room's if smaller. Only it
 * takes presses; the page under it stays usable.
 */
export function ChatOverlayLayout({ floating }: { floating: ReactNode }) {
  return <div className={styles.floating}>{floating}</div>;
}
