import type { KeyboardEvent, ReactNode, Ref } from 'react';
import styles from './IssuePanelLayout.module.css';

interface IssuePanelLayoutProps {
  /** The panel's element, for a container that marks text in it. */
  rootRef?: Ref<HTMLDivElement>;
  /** The header row: status, key, actions. */
  header: ReactNode;
  title: ReactNode;
  /** Status, assignee, priority, epic and sprint chips. */
  labels?: ReactNode;
  /** Why the issue is here (Inbox), above the description. */
  reason?: ReactNode;
  description?: ReactNode;
  /** The issue's files, under the description. */
  attachments?: ReactNode;
  /** Its parent, subtasks and linked issues, under the files. */
  related?: ReactNode;
  /** The tab bar; it sticks to the top while the body scrolls. */
  tabs?: ReactNode;
  /** The open tab's content (or the whole content when there are no tabs). */
  body: ReactNode;
  /** An overlay over the window (the attachment viewer). */
  viewer?: ReactNode;
  /** The issue's own page: a wider centred column. */
  page?: boolean;
  /** Files dropped anywhere on it but into a text being written. */
  onDropFiles?: (files: File[]) => void;
  /** The issue's own keys: the panel takes focus when pressed, so they reach it. */
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
}

/**
 * The right panel for one issue: a header over a scroll of title, labels,
 * reason, description, attachments, related, code, tabs and the open tab.
 */
export function IssuePanelLayout({
  header,
  title,
  labels,
  reason,
  description,
  attachments,
  related,
  tabs,
  body,
  viewer,
  page,
  onDropFiles,
  onKeyDown,
  rootRef,
}: IssuePanelLayoutProps) {
  return (
    <div
      ref={rootRef}
      data-testid="issue-panel"
      className={page ? `${styles.panel} ${styles.page}` : styles.panel}
      tabIndex={onKeyDown ? -1 : undefined}
      onKeyDown={onKeyDown}
      onDragOver={
        onDropFiles &&
        ((event) => {
          if (event.dataTransfer.types.includes('Files'))
            event.preventDefault();
        })
      }
      onDrop={
        onDropFiles &&
        ((event) => {
          // An editor took it (into its text) already.
          if (event.defaultPrevented) return;
          const files = [...event.dataTransfer.files];
          if (files.length === 0) return;
          event.preventDefault();
          onDropFiles(files);
        })
      }
    >
      {header}
      <div data-testid="issue-panel-scroll" className={styles.scroll}>
        <div data-testid="issue-panel-header" className={styles.head}>
          {title}
          {labels}
        </div>
        {reason}
        {description}
        {attachments}
        {related}
        {tabs ? (
          <section data-testid="issue-panel-tabbed" className={styles.tabbed}>
            {tabs}
            <div data-testid="issue-panel-body" className={styles.body}>
              {body}
            </div>
          </section>
        ) : (
          <div data-testid="issue-panel-body" className={styles.body}>
            {body}
          </div>
        )}
      </div>
      {viewer}
    </div>
  );
}
