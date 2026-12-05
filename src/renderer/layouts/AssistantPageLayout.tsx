import type { ReactNode } from 'react';
import styles from './AssistantPageLayout.module.css';

/** The Assistant page's main area: the chat, filling it. */
export function AssistantPageLayout({ children }: { children: ReactNode }) {
  return (
    <div data-testid="assistant-page" className={styles.page}>
      {children}
    </div>
  );
}
