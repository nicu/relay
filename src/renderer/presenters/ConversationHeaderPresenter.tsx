import {
  HeaderBar,
  HeaderItem,
  Icon,
  IssueLink,
  Text,
  ToolButton,
  type IssueLinkActions,
} from '../primitives';
import {
  DetailHeaderLeaveButtons,
  type DetailHeaderLeave,
} from './InboxDetailHeaderPresenter';

interface ConversationHeaderPresenterProps {
  title: string;
  /** The issue it's about; a general one shows its scope. */
  issueKey?: string;
  keyLink?: IssueLinkActions & { href: string };
  scope?: string;
  onDelete: () => void;
  deleteShortcut?: string;
  /** An issue's conversation: the way out (its page on its Assistant tab, Jira). */
  leave?: DetailHeaderLeave;
}

/** `✦ PAY-12 Test instructions` … `Delete` `| ↗ ⧉`. */
export function ConversationHeaderPresenter({
  title,
  issueKey,
  keyLink,
  scope,
  onDelete,
  deleteShortcut,
  leave,
}: ConversationHeaderPresenterProps) {
  return (
    <HeaderBar
      dense
      controls
      actions={
        <>
          <ToolButton
            size="header"
            icon="trash"
            label="Delete conversation"
            shortcut={deleteShortcut}
            onClick={onDelete}
          />
          {leave && (
            <HeaderItem priority={-1}>
              <DetailHeaderLeaveButtons {...leave} />
            </HeaderItem>
          )}
        </>
      }
    >
      <Icon name="sparkle" size="header" />
      {issueKey && (
        <Text variant="issueKey">
          {keyLink ? <IssueLink issueKey={issueKey} {...keyLink} /> : issueKey}
        </Text>
      )}
      <Text variant="windowTitle" truncate>
        {title || scope || 'Conversation'}
      </Text>
    </HeaderBar>
  );
}
