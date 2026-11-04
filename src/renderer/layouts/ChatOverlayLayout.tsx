import type { ReactNode } from 'react';
import styles from './ChatOverlayLayout.module.css';

/**
 * Over the window under its title bar (reference/assistant-sticky §1): the
 * floating chat at the top right, at its size or the window's if smaller,
 * clear of the composers at the pages' bottoms. Only it takes presses; the
 * page under it stays usable.
 */
export function ChatOverlayLayout({ floating }: { floating: ReactNode }) {
  return <div className={styles.floating}>{floating}</div>;
}
