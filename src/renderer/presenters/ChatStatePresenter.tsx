import type { ChatState } from '../../shared/assistant';
import { Dot, Loader } from '../primitives';
import styles from './ChatStatePresenter.module.css';

const TITLES: Record<ChatState, string> = {
  answering: 'Answering',
  needsYou: 'Needs you: a question or a draft to review',
};

/**
 * A chat's state, wherever chats are listed (the Assistant page's history,
 * the side panel's History): the writing dots while it answers, the violet
 * dot (waiting on you) while it needs you. Both glyphs share one cell, so
 * it keeps one width whatever the state.
 */
export function ChatStatePresenter({ state }: { state: ChatState | null }) {
  return (
    <span
      data-testid="chat-state"
      data-state={state ?? undefined}
      className={styles.mark}
      title={state ? TITLES[state] : undefined}
      aria-hidden={state ? undefined : true}
    >
      <span className={state === 'answering' ? undefined : styles.hidden}>
        <Loader size="inline" />
      </span>
      <span className={state === 'needsYou' ? undefined : styles.hidden}>
        <Dot tone="rev" />
      </span>
    </span>
  );
}
