import type { Ref } from 'react';
import {
  HeaderBar,
  Icon,
  IssueTypeIcon,
  SwitcherButton,
  ToolButton,
  type IconName,
  type IssueLinkActions,
} from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import { IssueKeyPresenter } from './IssueKeyPresenter';

interface ConversationHeaderPresenterProps {
  /** The chat's title ("What moved in my epics this week?", "New chat"). */
  title: string;
  /** The issue it's about: its type, key and summary lead. */
  issueKey?: string;
  type?: IssueTypeView;
  keyLink?: IssueLinkActions & { href: string };
  /** Without an issue type: what leads the title (✦; a rule's chat ≡). */
  icon?: IconName;
  /** New chat (`assistant.new`). */
  onNew: () => void;
  newShortcut?: string;
  /** Delete chat (`assistant.deleteChat`); none for a new chat. */
  onDelete?: () => void;
  deleteShortcut?: string;
  /** The title drops every chat (`assistant.history`): its menu is open. */
  historyOpen: boolean;
  historyRef: Ref<HTMLButtonElement>;
  onHistory: () => void;
  /** Back to the floating chat (`assistant.open { size: 'float' }`). */
  onFloat: () => void;
  floatShortcut?: string;
}

/**
 * Over the Assistant page's chat: `☑ PAY-12 Title ▾` (or `✦ Title ▾`), the
 * title dropping every chat (Chats), … 🗑 (Delete chat) `+` (New chat), then
 * Float (back to the floating chat).
 */
export function ConversationHeaderPresenter({
  title,
  issueKey,
  type,
  icon = 'sparkle',
  keyLink,
  onNew,
  newShortcut,
  onDelete,
  deleteShortcut,
  historyOpen,
  historyRef,
  onHistory,
  onFloat,
  floatShortcut,
}: ConversationHeaderPresenterProps) {
  return (
    <HeaderBar
      testId="chat-header"
      controls
      actions={
        <>
          {onDelete && (
            <ToolButton
              testId="chat-header-delete"
              size="header"
              icon="trash"
              label="Delete chat"
              shortcut={deleteShortcut}
              onClick={onDelete}
            />
          )}
          <ToolButton
            testId="chat-header-new"
            size="header"
            icon="plus"
            label="New chat"
            shortcut={newShortcut}
            onClick={onNew}
          />
          <ToolButton
            testId="chat-header-float"
            size="header"
            icon="chat-float"
            label="Float chat"
            shortcut={floatShortcut}
            onClick={onFloat}
          />
        </>
      }
    >
      {type ? (
        <IssueTypeIcon
          testId="chat-header-type"
          kind={type.kind}
          label={type.name}
          size="sm"
        />
      ) : (
        <Icon name={icon} size="sm" />
      )}
      {issueKey && (
        <IssueKeyPresenter issueKey={issueKey} keyLink={keyLink} header />
      )}
      <SwitcherButton
        testId="chat-header-chats"
        label={title}
        title="Chats"
        fit
        expanded={historyOpen}
        buttonRef={historyRef}
        onClick={onHistory}
      />
    </HeaderBar>
  );
}
