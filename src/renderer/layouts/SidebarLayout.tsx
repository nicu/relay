import type { ReactNode } from 'react';
import styles from './SidebarLayout.module.css';

/** Primary navigation, further sections (epics) below it, a footer at the bottom. */
export function SidebarLayout({
  primary,
  sections,
  footer,
}: {
  primary: ReactNode;
  sections: ReactNode;
  /** Pinned to the bottom (the Settings button). */
  footer?: ReactNode;
}) {
  return (
    <div className={styles.sidebar}>
      {primary}
      {sections}
      {footer && <div className={styles.footer}>{footer}</div>}
    </div>
  );
}
