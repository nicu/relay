import type { ReactNode } from 'react';
import { Surface } from '../primitives';
import styles from './StatusBarLayout.module.css';

/**
 * The window's status bar, under the page and the side panel: `start`
 * (what the app is doing) and `end` (the Assistant's chat tabs, ✦ and
 * Chats), which keeps its room and scrolls its tabs sideways.
 */
export function StatusBarLayout({
  start,
  end,
}: {
  start?: ReactNode;
  end?: ReactNode;
}) {
  return (
    <Surface
      testId="status-bar"
      as="footer"
      tone="side"
      edge="top"
      label="Status bar"
      className={styles.bar}
    >
      <div className={styles.start}>{start}</div>
      <div className={styles.end}>{end}</div>
    </Surface>
  );
}
