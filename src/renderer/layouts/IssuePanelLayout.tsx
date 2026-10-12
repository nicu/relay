import type { ReactNode } from 'react';
import styles from './IssuePanelLayout.module.css';

interface IssuePanelLayoutProps {
  /** The header row: status, key, actions. */
  header: ReactNode;
  title: ReactNode;
  /** Status, assignee, priority, epic and sprint chips. */
  labels?: ReactNode;
  /** Why the issue is here (Needs me), above the description. */
  reason?: ReactNode;
  description?: ReactNode;
  /** The tab bar; it sticks to the top while the body scrolls. */
  tabs?: ReactNode;
  /** The open tab's content (or the whole content when there are no tabs). */
  body: ReactNode;
  /** Docked under the scroll. */
  composer?: ReactNode;
}

/**
 * The right panel for one issue: a header over a scroll of title, labels,
 * reason, description, tabs and the open tab, with the composer docked at the bottom.
 */
export function IssuePanelLayout({
  header,
  title,
  labels,
  reason,
  description,
  tabs,
  body,
  composer,
}: IssuePanelLayoutProps) {
  return (
    <div className={styles.panel}>
      {header}
      <div className={styles.scroll}>
        <div className={styles.head}>
          {title}
          {labels}
        </div>
        {reason}
        {description}
        {tabs ? (
          <section className={styles.tabbed}>
            {tabs}
            <div className={styles.body}>{body}</div>
          </section>
        ) : (
          <div className={styles.body}>{body}</div>
        )}
      </div>
      {composer}
    </div>
  );
}
