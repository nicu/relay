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
        <Text testId="chat-window-title" variant="rowTitle" truncate>
          {title}
        </Text>
      </span>
      <span className={styles.tools}>
        <ToolButton
          testId="chat-window-minimize"
          size="header"
          icon="minus"
          label="Minimize"
          shortcut={minimiseShortcut}
          onClick={onMinimise}
        />
        <ToolButton
          testId="chat-window-expand"
          size="header"
          icon="chat-page"
          label="Open as a page"
          shortcut={expandShortcut}
          onClick={onExpand}
        />
        <ToolButton
          testId="chat-window-close"
          size="header"
          icon="close"
          label="Close"
          onClick={onClose}
        />
      </span>
    </div>
  );
}
