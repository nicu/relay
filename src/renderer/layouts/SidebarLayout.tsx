import type { ReactNode } from 'react';
import styles from './SidebarLayout.module.css';

/** Primary navigation, then further sections (epics) below it. */
export function SidebarLayout({
  primary,
  sections,
}: {
  primary: ReactNode;
  sections: ReactNode;
}) {
  return (
    <div className={styles.sidebar}>
      {primary}
      {sections}
    </div>
  );
}
