import type { ReactNode } from 'react';
import styles from './AssistantPageChatLayout.module.css';

interface AssistantPageChatLayoutProps {
  header: ReactNode;
  /** Scrolls; its content keeps to the chat's measure, centred. */
  body: ReactNode;
  /** Docked under the body at the same measure (the ask box). */
  footer?: ReactNode;
  /** Centres the body vertically too (the new chat's empty state). */
  centred?: boolean;
}

/**
 * The Assistant page's chat column: its header, then the messages at
 * `--assistant-chat-max-w` in the middle of the column, the box under them.
 */
export function AssistantPageChatLayout({
  header,
  body,
  footer,
  centred,
}: AssistantPageChatLayoutProps) {
  return (
    <div data-testid="assistant-chat" className={styles.chat}>
      <div data-testid="assistant-chat-header" className={styles.header}>
        {header}
      </div>
      <div
        data-testid="assistant-chat-body"
        className={centred ? `${styles.body} ${styles.centred}` : styles.body}
      >
        <div className={styles.measure}>{body}</div>
      </div>
      {footer && (
        <div data-testid="assistant-chat-footer" className={styles.footer}>
          <div className={styles.measure}>{footer}</div>
        </div>
      )}
    </div>
  );
}
