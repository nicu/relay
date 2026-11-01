import type { ReactNode } from 'react';
import { Surface } from '../primitives';
import styles from './AssistantSidebarLayout.module.css';

/**
 * The side panel's Assistant (reference/assistant-current §1, §6): the
 * header, the toolbar row under it (a hairline below), the messages
 * scrolling under them, and the ask box docked at the bottom
 * (a hairline above).
 */
export function AssistantSidebarLayout({
  name,
  header,
  toolbar,
  messages,
  composer,
}: {
  /** Names the panel for code that asks where focus is (`data-panel`). */
  name?: string;
  header: ReactNode;
  toolbar: ReactNode;
  /** Scrolls; the chat in it keeps itself at the newest. */
  messages: ReactNode;
  composer: ReactNode;
}) {
  return (
    <div
      data-testid="assistant-sidebar"
      className={styles.panel}
      data-panel={name}
    >
      {header}
      <Surface
        testId="assistant-sidebar-toolbar"
        tone="side"
        edge="bottom"
        edgeTone="line"
        className={styles.toolbar}
      >
        {toolbar}
      </Surface>
      <div data-testid="assistant-sidebar-messages" className={styles.messages}>
        {messages}
      </div>
      <Surface
        testId="assistant-sidebar-composer"
        tone="side"
        edge="top"
        edgeTone="line"
        className={styles.composer}
      >
        {composer}
      </Surface>
    </div>
  );
}
