import { Dot } from './Dot';
import { Icon } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './ChatPill.module.css';

/**
 * A minimised chat (reference/assistant-sticky §6): ✦, the scope's key in
 * mono, the chat's title, a green dot while an answer is written, and the
 * key that brings it back. A click restores it.
 */
export function ChatPill({
  testId,
  scope,
  title,
  writing,
  shortcut,
  onClick,
}: {
  testId?: TestId;
  scope?: string;
  title: string;
  writing?: boolean;
  shortcut?: string;
  onClick: () => void;
}) {
  return (
    <button
      {...testAttrs(testId, 'chat-pill', title)}
      type="button"
      className={styles.pill}
      title="Show the chat"
      onClick={onClick}
    >
      <span className={styles.mark}>
        <Icon name="sparkle" size="sm" />
      </span>
      {scope && <span className={styles.scope}>{scope}</span>}
      <span className={styles.title}>{title}</span>
      {writing && <Dot tone="ok" />}
      {shortcut && <kbd className={styles.key}>{shortcut}</kbd>}
    </button>
  );
}
