import type { Ref } from 'react';
import { Divider, Icon, Text, ToolButton } from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './AssistantToolbarPresenter.module.css';

/**
 * The side panel Assistant's toolbar row (reference/assistant-current §1):
 * `☑ KEY · chat title` on the left (the key as rows draw it, not a link;
 * a rule's chat: `≡ Rule name · chat title`);
 * New chat, History (this scope's chats), Delete (the chat shown) and Open
 * in main area (⇧⌘A) on the right.
 */
export function AssistantToolbarPresenter({
  issueKey,
  type,
  ruleName,
  title,
  newChatShortcut,
  onNewChat,
  historyRef,
  historyOpen,
  historyLabel,
  onHistory,
  onDelete,
  openInMainShortcut,
  onOpenInMain,
}: {
  /** The chat's issue; none for a general chat moved here. */
  issueKey?: string;
  /** Its issue's type, when Relay holds the issue: the icon before the key. */
  type?: IssueTypeView;
  /** A rule's chat: the rule's name, where an issue's chat has its key. */
  ruleName?: string;
  /** The chat's title, or `new chat`. */
  title: string;
  newChatShortcut?: string;
  onNewChat: () => void;
  historyRef: Ref<HTMLButtonElement>;
  historyOpen: boolean;
  /** History's name (`Chats for PAY-12`). */
  historyLabel: string;
  onHistory: () => void;
  /** None while there's no chat yet (a new one). */
  onDelete?: () => void;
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
        {ruleName !== undefined && (
          <>
            <Icon name="rule" size="sm" />
            <span className={styles.title}>
              <Text testId="assistant-toolbar-rule" variant="detail" truncate>
                {ruleName}
              </Text>
            </span>
            <Text variant="detailFaint">·</Text>
          </>
        )}
        <span className={styles.title}>
          <Text testId="assistant-toolbar-title" variant="detailFaint" truncate>
            {title}
          </Text>
        </span>
      </span>
      <span className={styles.tools}>
        <ToolButton
          testId="assistant-toolbar-new-chat"
          size="header"
          icon="plus"
          label="New chat"
          shortcut={newChatShortcut}
          onClick={onNewChat}
        />
        <ToolButton
          testId="assistant-toolbar-history"
          size="header"
          icon="history"
          label={historyLabel}
          popup
          expanded={historyOpen}
          buttonRef={historyRef}
          onClick={onHistory}
        />
        <ToolButton
          testId="assistant-toolbar-delete"
          size="header"
          icon="trash"
          label="Delete chat"
          disabled={!onDelete}
          onClick={onDelete}
        />
        <Divider vertical />
        <ToolButton
          testId="assistant-toolbar-open-in-main"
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
