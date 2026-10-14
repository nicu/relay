import type { ReactNode } from 'react';
import styles from './DetailPanelLayout.module.css';

interface DetailPanelLayoutProps {
  /** The header row; its actions carry their own menus. */
  header: ReactNode;
  body: ReactNode;
  /** The body scrolls and pads itself (a switched panel's pane). */
  bare?: boolean;
}

/** The right panel's item view: a header of actions over a scrolling body. */
export function DetailPanelLayout({
  header,
  body,
  bare,
}: DetailPanelLayoutProps) {
  return (
    <div className={styles.panel}>
      {header}
      <div className={bare ? styles.bare : styles.body}>{body}</div>
    </div>
  );
}
