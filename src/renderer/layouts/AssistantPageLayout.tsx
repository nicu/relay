import type { ReactNode } from 'react';
import { Divider } from '../primitives';
import styles from './AssistantPageLayout.module.css';

interface AssistantPageLayoutProps {
  /** The chats: header, search, the grouped list; none while hidden. */
  history?: ReactNode;
  /** The open chat, or the new chat's empty state. */
  chat: ReactNode;
}

/**
 * The Assistant page's main area: the history column at its own width
 * (`--assistant-history-w`), a hairline, then the chat filling the rest;
 * without the history (hidden, `assistant.toggleHistory`) the chat fills it
 * all. The context column is the window's right panel.
 */
export function AssistantPageLayout({
  history,
  chat,
}: AssistantPageLayoutProps) {
  if (!history) {
    return (
      <div
        data-testid="assistant-page"
        className={`${styles.page} ${styles.solo}`}
      >
        <div data-testid="assistant-page-chat" className={styles.chat}>
          {chat}
        </div>
      </div>
    );
  }
  return (
    <div data-testid="assistant-page" className={styles.page}>
      <div data-testid="assistant-page-history" className={styles.history}>
        {history}
      </div>
      <Divider column />
      <div data-testid="assistant-page-chat" className={styles.chat}>
        {chat}
      </div>
    </div>
  );
}
