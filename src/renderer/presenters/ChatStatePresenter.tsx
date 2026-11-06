import { Dot, Loader } from '../primitives';
import type { ChatMark } from '../view-models/chatTabs';
import styles from './ChatStatePresenter.module.css';

const TITLES: Record<ChatMark, string> = {
  answering: 'Answering',
  needsYou: 'Needs you: a question or a draft to review',
  answered: 'Answer ready',
};

/**
 * A chat's state, wherever chats are listed (the Assistant page's history,
 * Chats, the status bar's tabs): a spinning ring while it answers, the
 * violet dot (waiting on you) while it needs you, the accent dot for an
 * answer not seen yet. The glyphs share one cell, so it keeps one width
 * whatever the state.
 */
export function ChatStatePresenter({ state }: { state: ChatMark | null }) {
  return (
    <span
      data-testid="chat-state"
      data-state={state ?? undefined}
      className={styles.mark}
      title={state ? TITLES[state] : undefined}
      aria-hidden={state ? undefined : true}
    >
      <span className={state === 'answering' ? undefined : styles.hidden}>
        <Loader size="ring" label="Answering" />
      </span>
      <span className={state === 'needsYou' ? undefined : styles.hidden}>
        <Dot tone="rev" />
      </span>
      <span className={state === 'answered' ? undefined : styles.hidden}>
        <Dot tone="sel" />
      </span>
    </span>
  );
}
