import {
  GhostButton,
  HeaderBar,
  Icon,
  IssueLink,
  IssueTypeIcon,
  Text,
  ToolButton,
  type IssueLinkActions,
} from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import { PanelTogglePresenter } from './PanelTogglePresenter';

interface ConversationHeaderPresenterProps {
  /** The chat's title ("What moved in my epics this week?", "New chat"). */
  title: string;
  /** The issue it's about: its type, key and summary lead. */
  issueKey?: string;
  type?: IssueTypeView;
  keyLink?: IssueLinkActions & { href: string };
  /** Move to sidebar (`assistant.moveToSidebar`). */
  onMoveToSidebar: () => void;
  moveShortcut?: string;
  /** New chat (`assistant.newConversation`). */
  onNew: () => void;
  newShortcut?: string;
  /** The page's list of chats shows (`assistant.toggleHistory`). */
  historyOpen: boolean;
  onToggleHistory: () => void;
  historyShortcut?: string;
}

/**
 * Over the Assistant page's chat: the list of chats' toggle (pressed while
 * it shows), `☑ PAY-12 Title` (or `✦ Title`) … `+` (New chat) `▣ Move to
 * sidebar`.
 */
export function ConversationHeaderPresenter({
  title,
  issueKey,
  type,
  keyLink,
  onMoveToSidebar,
  moveShortcut,
  onNew,
  newShortcut,
  historyOpen,
  onToggleHistory,
  historyShortcut,
}: ConversationHeaderPresenterProps) {
  return (
    <HeaderBar
      controls
      actions={
        <>
          <ToolButton
            size="header"
            icon="plus"
            label="New chat"
            shortcut={newShortcut}
            onClick={onNew}
          />
          <GhostButton
            icon="dock"
            label="Move to sidebar"
            title="Back to the sidebar"
            shortcut={moveShortcut}
            onClick={onMoveToSidebar}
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
        <IssueTypeIcon kind={type.kind} label={type.name} size="header" />
      ) : (
        <Icon name="sparkle" size="header" />
      )}
      {issueKey && (
        <Text variant="issueKey">
          {keyLink ? <IssueLink issueKey={issueKey} {...keyLink} /> : issueKey}
        </Text>
      )}
      <Text variant="viewTitle" truncate>
        {title}
      </Text>
    </HeaderBar>
  );
}
