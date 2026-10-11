import type { KeyboardEventHandler, ReactNode } from 'react';
import styles from './RuleEditorLayout.module.css';

interface RuleEditorLayoutProps {
  header: ReactNode;
  body: ReactNode;
  footer: ReactNode;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
}

/** The rule editor in the right panel: header, scrolling sections, footer. */
export function RuleEditorLayout({
  header,
  body,
  footer,
  onKeyDown,
}: RuleEditorLayoutProps) {
  return (
    <div className={styles.panel} data-rule-editor onKeyDown={onKeyDown}>
      {header}
      <div className={styles.body}>{body}</div>
      {footer}
    </div>
  );
}
