import type { KeyboardEventHandler, ReactNode } from 'react';
import styles from './RuleEditorLayout.module.css';

interface RuleEditorLayoutProps {
  header: ReactNode;
  /** A bar pinned under the header (re-sort). */
  banner?: ReactNode;
  body: ReactNode;
  footer: ReactNode;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
}

/** The rule editor in the right panel: header, scrolling sections, footer. */
export function RuleEditorLayout({
  header,
  banner,
  body,
  footer,
  onKeyDown,
}: RuleEditorLayoutProps) {
  return (
    <div className={styles.panel} data-rule-editor onKeyDown={onKeyDown}>
      {header}
      {banner && <div className={styles.banner}>{banner}</div>}
      <div className={styles.body}>{body}</div>
      {footer}
    </div>
  );
}
