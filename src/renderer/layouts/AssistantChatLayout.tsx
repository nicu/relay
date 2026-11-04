import type { ReactNode, Ref } from 'react';
import { Divider } from '../primitives';
import styles from './AssistantChatLayout.module.css';

/**
 * The window's chat, the same docked and floating
 * (reference/assistant-sticky): its head (tabs and tools), the messages
 * scrolling, then the ask box.
 */
export function AssistantChatLayout({
  name,
  label,
  status,
  panelRef,
  top,
  head,
  messages,
  composer,
}: {
  /** Names the panel for code that asks where focus is (`data-panel`). */
  name?: string;
  /** What assistive tech calls the chat (`Assistant, APP-30`). */
  label: string;
  /** Said politely as it changes (`Answering…`, `Answer ready`). */
  status?: string;
  /** The chat's element: its own keys (Esc) listen here; Esc in the box focuses it. */
  panelRef?: Ref<HTMLElement>;
  /** Over its head: the side panel's switch, while the chat is its tab. */
  top?: ReactNode;
  head: ReactNode;
  /** Scrolls; the chat in it keeps itself at the newest. */
  messages: ReactNode;
  composer: ReactNode;
}) {
  return (
    <section
      ref={panelRef}
      data-testid="assistant-chat"
      className={styles.chat}
      data-panel={name}
      aria-label={label}
      tabIndex={-1}
    >
      <div className={styles.status} role="status" aria-live="polite">
        {status}
      </div>
      {top && <div className={styles.top}>{top}</div>}
      <div data-testid="assistant-chat-head" className={styles.head}>
        {head}
      </div>
      <Divider />
      <div data-testid="assistant-chat-messages" className={styles.messages}>
        {messages}
      </div>
      <div data-testid="assistant-chat-composer" className={styles.composer}>
        {composer}
      </div>
    </section>
  );
}
