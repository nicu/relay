import type { ReactNode } from 'react';
import { Surface } from '../primitives';
import styles from './AssistantSidebarLayout.module.css';

/**
 * The side panel's Assistant (reference/assistant-current §1, §6): the
 * header, the toolbar row under it (a hairline below), the recipes strip,
 * the messages scrolling under them, and the ask box docked at the bottom
 * (a hairline above).
 */
export function AssistantSidebarLayout({
  name,
  header,
  toolbar,
  recipes,
  messages,
  composer,
}: {
  /** Names the panel for code that asks where focus is (`data-panel`). */
  name?: string;
  header: ReactNode;
  toolbar: ReactNode;
  /** None while the place has no recipes. */
  recipes?: ReactNode;
  /** Scrolls; the chat in it keeps itself at the newest. */
  messages: ReactNode;
  composer: ReactNode;
}) {
  return (
    <div className={styles.panel} data-panel={name}>
      {header}
      <Surface
        tone="side"
        edge="bottom"
        edgeTone="line"
        className={styles.toolbar}
      >
        {toolbar}
      </Surface>
      {recipes && (
        <Surface
          tone="side"
          edge="bottom"
          edgeTone="line"
          className={styles.recipes}
        >
          {recipes}
        </Surface>
      )}
      <div className={styles.messages}>{messages}</div>
      <Surface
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
