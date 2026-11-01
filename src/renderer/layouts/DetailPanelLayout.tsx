import type { KeyboardEventHandler, ReactNode } from 'react';
import styles from './DetailPanelLayout.module.css';

interface DetailPanelLayoutProps {
  /** The header row; its actions carry their own menus. */
  header: ReactNode;
  body: ReactNode;
  /** The body scrolls and pads itself (a switched panel's pane). */
  bare?: boolean;
  /** A row under the body (the rule editor's Save · Restore). */
  footer?: ReactNode;
  /** Names the panel for code that asks where focus is (`data-panel`). */
  name?: string;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
}

/** The right panel's item view: a header of actions over a scrolling body. */
export function DetailPanelLayout({
  header,
  body,
  bare,
  footer,
  name,
  onKeyDown,
}: DetailPanelLayoutProps) {
  return (
    <div
      data-testid="detail-panel"
      className={styles.panel}
      data-panel={name}
      onKeyDown={onKeyDown}
    >
      {header}
      <div
        data-testid="detail-panel-body"
        className={bare ? styles.bare : styles.body}
      >
        {body}
      </div>
      {footer}
    </div>
  );
}
