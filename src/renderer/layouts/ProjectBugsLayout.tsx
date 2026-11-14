import type { ReactNode } from 'react';
import styles from './ProjectBugsLayout.module.css';

/**
 * A project's Bugs view: its range switch, two cards side by side (where
 * bug fixes land, by component), and its bounce-backs under them, as rows
 * of the list, the whole scrolling with the page.
 */
export function ProjectBugsLayout({
  range,
  files,
  components,
  bounces,
}: {
  range: ReactNode;
  files: ReactNode;
  components: ReactNode;
  bounces: ReactNode;
}) {
  return (
    <div data-testid="project-bugs" className={styles.view}>
      <div className={styles.range}>{range}</div>
      <div className={styles.cards}>
        {files}
        {components}
      </div>
      <div className={styles.bounces}>{bounces}</div>
    </div>
  );
}
