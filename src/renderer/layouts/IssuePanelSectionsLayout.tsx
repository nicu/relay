import type { ReactNode } from 'react';
import styles from './IssuePanelSectionsLayout.module.css';

/**
 * The rail's sections (Development, Connections, Linked work) inside the
 * issue panel, under the files: stacked edge to edge, as the panel's tabs
 * are, so they read as the page rail's do (`RailLayout`).
 */
export function IssuePanelSectionsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div data-testid="issue-panel-sections" className={styles.sections}>
      {children}
    </div>
  );
}
