import type { ReactNode } from 'react';
import type { Platform } from '../../shared/window-frame';
import { Surface } from '../primitives';
import type { SidebarMode } from './WindowFrameLayout';
import styles from './TitleBarLayout.module.css';

interface TitleBarLayoutProps {
  platform: Platform;
  /** Over the sidebar the lead column is exactly as wide; over the rail it hugs its content. */
  sidebarMode: SidebarMode;
  /** Window controls or app menu at the far left. */
  lead?: ReactNode;
  /** Pinned to the right edge of the lead column (sidebar toggle). */
  leadAction: ReactNode;
  history: ReactNode;
  search: ReactNode;
  status: ReactNode;
  /** Window controls at the far right (Windows, GNOME). */
  captions?: ReactNode;
}

export function TitleBarLayout({
  platform,
  sidebarMode,
  lead,
  leadAction,
  history,
  search,
  status,
  captions,
}: TitleBarLayoutProps) {
  return (
    <Surface
      testId="title-bar"
      as="header"
      tone="side"
      edge="bottom"
      className={`${styles.bar} ${styles[platform]}`}
    >
      <Surface
        testId="title-bar-lead"
        tone="side"
        edge={sidebarMode === 'full' ? 'right' : undefined}
        className={
          sidebarMode === 'full'
            ? styles.lead
            : `${styles.lead} ${styles.leadRail}`
        }
      >
        {lead}
        <span className={styles.leadAction}>{leadAction}</span>
      </Surface>
      <div className={styles.middle}>
        <div data-testid="title-bar-history" className={styles.history}>
          {history}
        </div>
        <div data-testid="title-bar-search" className={styles.search}>
          {search}
        </div>
        <div data-testid="title-bar-status" className={styles.status}>
          {status}
        </div>
      </div>
      {captions}
    </Surface>
  );
}
