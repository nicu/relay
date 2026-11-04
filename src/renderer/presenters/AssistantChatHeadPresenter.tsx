import type { PointerEvent, Ref } from 'react';
import { ChatTab, ChatTabStrip, Icon, ToolButton } from '../primitives';
import type { ChatTabView } from '../view-models/assistantChat';
import styles from './AssistantChatHeadPresenter.module.css';

/**
 * The chat's head, the same docked and floating: its tabs (the pinned
 * chats, then the selection's, each with its pin), then Chats (its history
 * menu), New chat, ⋯ (where it shows), Minimise while floating, and Close.
 * A floating chat is dragged by it.
 */
export function AssistantChatHeadPresenter({
  tabs,
  pinShortcut,
  onTab,
  onPin,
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
  tabs: readonly ChatTabView[];
  pinShortcut?: string;
  onTab: (tab: ChatTabView) => void;
  onPin: (tab: ChatTabView) => void;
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
  const shortcut = pinShortcut ? ` (${pinShortcut})` : '';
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
      <ChatTabStrip label="Open chats">
        {tabs.map((tab) => (
          <ChatTab
            key={tab.id}
            testId={{ id: 'assistant-chat-tab', 'data-tab': tab.id }}
            lead={tab.lead && <Icon name={tab.lead} size="xs" />}
            mono={tab.mono}
            active={tab.active}
            pinned={tab.pinned}
            title={tab.title}
            pinTitle={
              tab.pinned
                ? `Unpin: the tab closes${tab.active ? shortcut : ''}`
                : `Pin: keep this chat as a tab${tab.active ? shortcut : ''}`
            }
            onShow={() => onTab(tab)}
            onPin={() => onPin(tab)}
          >
            {tab.label}
          </ChatTab>
        ))}
      </ChatTabStrip>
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
