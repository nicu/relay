import type { ReactNode } from 'react';
import type { Platform } from '../../shared/window-frame';
import { Surface } from '../primitives';
import styles from './DialogTitleBarLayout.module.css';

interface DialogTitleBarLayoutProps {
  platform: Platform;
  /** Window controls at the far left (macOS). */
  lead?: ReactNode;
  /** Centred over the whole bar. */
  title: ReactNode;
  /** Window controls at the far right (Windows, GNOME). */
  captions?: ReactNode;
}

/** Compact 40px title bar for fixed-size dialogs, title centred. */
export function DialogTitleBarLayout({
  platform,
  lead,
  title,
  captions,
}: DialogTitleBarLayoutProps) {
  return (
    <Surface
      testId="dialog-title-bar"
      as="header"
      tone="side"
      edge="bottom"
      className={`${styles.bar} ${styles[platform]}`}
    >
      <div className={styles.lead}>{lead}</div>
      <div data-testid="dialog-title-bar-title" className={styles.title}>
        {title}
      </div>
      <div className={styles.captions}>{captions}</div>
    </Surface>
  );
}
