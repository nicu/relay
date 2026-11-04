import type { PointerEvent, Ref } from 'react';
import { Text, ToolButton } from '../primitives';
import styles from './AssistantChatHeadPresenter.module.css';

/**
 * The chat's head, the same docked and floating: its title (its
 * conversation's, or `New chat`), then Chats (its history menu), New chat,
 * ⋯ (where it shows), Minimise while floating, and Close. A floating chat
 * is dragged by it.
 */
export function AssistantChatHeadPresenter({
  title,
  historyRef,
  historyOpen,
  onHistory,
  moreRef,
  moreOpen,
  onMore,
  onNew,
  onMinimise,
  onClose,
  closeShortcut,
  onDragStart,
}: {
  title: string;
  historyRef: Ref<HTMLButtonElement>;
  historyOpen: boolean;
  onHistory: () => void;
  /** Where the chat shows: Dock, Float, Page. */
  moreRef: Ref<HTMLButtonElement>;
  moreOpen: boolean;
  onMore: () => void;
  onNew: () => void;
  /** Floating: folds it to its pill. */
  onMinimise?: () => void;
  onClose?: () => void;
  closeShortcut?: string;
  /** Floating: a press on the row (not a button) starts a drag. */
  onDragStart?: (event: PointerEvent<HTMLDivElement>) => void;
}) {
  return (
    <div
      className={onDragStart ? `${styles.head} ${styles.drag}` : styles.head}
      onPointerDown={(event) => {
        if (!onDragStart || (event.target as Element).closest('button')) {
          return;
        }
        onDragStart(event);
      }}
    >
      <span className={styles.title}>
        <Text testId="assistant-chat-title" variant="rowTitle" truncate>
          {title}
        </Text>
      </span>
      <span className={styles.tools}>
        <ToolButton
          testId="assistant-chat-history"
          size="header"
          icon="history"
          label="Chats"
          popup
          expanded={historyOpen}
          buttonRef={historyRef}
          onClick={onHistory}
        />
        <ToolButton
          testId="assistant-chat-new"
          size="header"
          icon="plus"
          label="New chat"
          onClick={onNew}
        />
        <ToolButton
          testId="assistant-chat-more"
          size="header"
          icon="more"
          label="Where the chat shows"
          popup
          expanded={moreOpen}
          buttonRef={moreRef}
          onClick={onMore}
        />
        {onMinimise && (
          <ToolButton
            testId="assistant-chat-minimise"
            size="header"
            icon="minus"
            label="Minimise"
            onClick={onMinimise}
          />
        )}
        {onClose && (
          <ToolButton
            testId="assistant-chat-close"
            size="header"
            icon="close"
            label="Close"
            shortcut={closeShortcut}
            onClick={onClose}
          />
        )}
      </span>
    </div>
  );
}
