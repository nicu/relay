import { Text, ToolButton } from '../primitives';
import styles from './AssistantChatHeadPresenter.module.css';

/**
 * The floating chat's head: its title (its conversation's, or `New
 * chat`), then Minimise (into its status bar tab), Open as a page, and
 * Close.
 */
export function AssistantChatHeadPresenter({
  title,
  onMinimise,
  minimiseShortcut,
  onExpand,
  expandShortcut,
  onClose,
}: {
  title: string;
  onMinimise: () => void;
  minimiseShortcut?: string;
  /** Opens the chat as the Assistant page. */
  onExpand: () => void;
  expandShortcut?: string;
  onClose: () => void;
}) {
  return (
    <div className={styles.head}>
      <span className={styles.title}>
        <Text testId="assistant-chat-title" variant="rowTitle" truncate>
          {title}
        </Text>
      </span>
      <span className={styles.tools}>
        <ToolButton
          testId="assistant-chat-minimise"
          size="header"
          icon="minus"
          label="Minimise"
          shortcut={minimiseShortcut}
          onClick={onMinimise}
        />
        <ToolButton
          testId="assistant-chat-expand"
          size="header"
          icon="chat-page"
          label="Open as a page"
          shortcut={expandShortcut}
          onClick={onExpand}
        />
        <ToolButton
          testId="assistant-chat-close"
          size="header"
          icon="close"
          label="Close"
          onClick={onClose}
        />
      </span>
    </div>
  );
}
