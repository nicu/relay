import type { Ref } from 'react';
import { Divider, Text, ToolButton } from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './AssistantToolbarPresenter.module.css';

/**
 * The side panel Assistant's toolbar row (reference/assistant-current §1):
 * `☑ KEY · chat title` on the left (the key as rows draw it, not a link); New chat, History (this scope's chats)
 * and Open in main area (⇧⌘A) on the right.
 */
export function AssistantToolbarPresenter({
  issueKey,
  type,
  title,
  newChatShortcut,
  onNewChat,
  historyRef,
  historyOpen,
  onHistory,
  openInMainShortcut,
  onOpenInMain,
}: {
  /** The chat's issue; none for a general chat moved here. */
  issueKey?: string;
  /** Its issue's type, when Relay holds the issue: the icon before the key. */
  type?: IssueTypeView;
  /** The chat's title, or `new chat`. */
  title: string;
  newChatShortcut?: string;
  onNewChat: () => void;
  historyRef: Ref<HTMLButtonElement>;
  historyOpen: boolean;
  onHistory: () => void;
  openInMainShortcut?: string;
  /** None while there's no chat to move yet. */
  onOpenInMain?: () => void;
}) {
  return (
    <>
      <span className={styles.label}>
        {issueKey && (
          <>
            <IssueKeyPresenter issueKey={issueKey} type={type} />
            <Text variant="detailFaint">·</Text>
          </>
        )}
        <span className={styles.title}>
          <Text variant="detailFaint" truncate>
            {title}
          </Text>
        </span>
      </span>
      <span className={styles.tools}>
        <ToolButton
          size="header"
          icon="plus"
          label="New chat"
          shortcut={newChatShortcut}
          onClick={onNewChat}
        />
        <ToolButton
          size="header"
          icon="history"
          label={issueKey ? `Chats for ${issueKey}` : 'Chats'}
          popup
          expanded={historyOpen}
          buttonRef={historyRef}
          onClick={onHistory}
        />
        <Divider vertical />
        <ToolButton
          size="header"
          icon="arrow-up-right"
          label="Open in main area"
          shortcut={openInMainShortcut}
          disabled={!onOpenInMain}
          onClick={onOpenInMain}
        />
      </span>
    </>
  );
}
