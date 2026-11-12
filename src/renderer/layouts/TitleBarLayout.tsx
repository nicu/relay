import type { ReactNode } from 'react';
import type { Platform } from '../../shared/window-frame';
import { Surface } from '../primitives';
import type { SidebarMode } from './WindowFrameLayout';
import styles from './TitleBarLayout.module.css';

interface TitleBarLayoutProps {
  platform: Platform;
  /** Over the sidebar the lead column is exactly as wide; over the rail or none it hugs its content. */
  sidebarMode: SidebarMode;
  /** The window's controls (macOS) or the ≡ menu at the start of the row. */
  lead?: ReactNode;
  /** At the lead column's end (the sidebar toggle). */
  leadAction: ReactNode;
  /** Recently viewed, back and forward. */
  history: ReactNode;
  /** The tab strip and its +. */
  tabs: ReactNode;
  /** Window buttons at the row's end (Windows' overlay space, GNOME's). */
  captions?: ReactNode;
  /** Window buttons on the row's start (a desktop that puts them left). */
  leadCaptions?: ReactNode;
}

/**
 * The one row at the top: the window's controls or menu, the sidebar
 * toggle, Recently viewed, back and forward, then the tabs. Empty space
 * drags the window, and a double-click on it does what the system says
 * (Electron's drag regions follow macOS's "double-click a title bar" and
 * maximise elsewhere); everything on it is `no-drag`.
 */
export function TitleBarLayout({
  platform,
  sidebarMode,
  lead,
  leadAction,
  history,
  tabs,
  captions,
  leadCaptions,
}: TitleBarLayoutProps) {
  return (
    <Surface
      testId="title-bar"
      as="header"
      tone="frame"
      className={`${styles.bar} ${styles[platform]}`}
    >
      {leadCaptions}
      <div
        data-testid="title-bar-lead"
        className={
          sidebarMode === 'full'
            ? styles.lead
            : `${styles.lead} ${styles.leadRail}`
        }
      >
        {lead}
        <span className={styles.leadAction}>{leadAction}</span>
      </div>
      <div className={styles.middle}>
        <div data-testid="title-bar-history" className={styles.history}>
          {history}
        </div>
        {tabs}
      </div>
      {captions}
    </Surface>
  );
}
