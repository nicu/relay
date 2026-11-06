import {
  HeaderBar,
  Icon,
  IssueLink,
  IssueTypeIcon,
  Text,
  ToolButton,
  type IconName,
  type IssueLinkActions,
} from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import { PanelTogglePresenter } from './PanelTogglePresenter';

interface ConversationHeaderPresenterProps {
  /** The chat's title ("What moved in my epics this week?", "New chat"). */
  title: string;
  /** The issue it's about: its type, key and summary lead. */
  issueKey?: string;
  type?: IssueTypeView;
  keyLink?: IssueLinkActions & { href: string };
  /** Without an issue type: what leads the title (✦; a rule's chat ≡). */
  icon?: IconName;
  /** New chat (`assistant.newConversation`). */
  onNew: () => void;
  newShortcut?: string;
  /** Delete chat (`assistant.deleteConversation`); none for a new chat. */
  onDelete?: () => void;
  deleteShortcut?: string;
  /** The page's list of chats shows (`assistant.toggleHistory`). */
  historyOpen: boolean;
  onToggleHistory: () => void;
  historyShortcut?: string;
  /** Back to the floating chat (`assistant.moveToSidebar`). */
  onFloat: () => void;
  floatShortcut?: string;
}

/**
 * Over the Assistant page's chat: the list of chats' toggle (pressed while
 * it shows), `☑ PAY-12 Title` (or `✦ Title`) … 🗑 (Delete chat) `+` (New
 * chat), then Float (back to the floating chat).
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
  onToggleHistory,
  historyShortcut,
  onFloat,
  floatShortcut,
}: ConversationHeaderPresenterProps) {
  return (
    <HeaderBar
      testId="conversation-header"
      controls
      actions={
        <>
          {onDelete && (
            <ToolButton
              testId="conversation-header-delete"
              size="header"
              icon="trash"
              label="Delete chat"
              shortcut={deleteShortcut}
              onClick={onDelete}
            />
          )}
          <ToolButton
            testId="conversation-header-new"
            size="header"
            icon="plus"
            label="New chat"
            shortcut={newShortcut}
            onClick={onNew}
          />
          <ToolButton
            testId="conversation-header-float"
            size="header"
            icon="chat-float"
            label="Float chat"
            shortcut={floatShortcut}
            onClick={onFloat}
          />
        </>
      }
    >
      <PanelTogglePresenter
        side="left"
        size="header"
        label={historyOpen ? 'Hide chats' : 'Show chats'}
        open={historyOpen}
        shortcut={historyShortcut}
        onToggle={onToggleHistory}
      />
      {type ? (
        <IssueTypeIcon
          testId="conversation-header-type"
          kind={type.kind}
          label={type.name}
          size="header"
        />
      ) : (
        <Icon name={icon} size="header" />
      )}
      {issueKey && (
        <Text testId="issue-key" variant="issueKey">
          {keyLink ? (
            <IssueLink
              testId="issue-key-link"
              issueKey={issueKey}
              {...keyLink}
            />
          ) : (
            issueKey
          )}
        </Text>
      )}
      <Text testId="conversation-header-title" variant="viewTitle" truncate>
        {title}
      </Text>
    </HeaderBar>
  );
}
