import { useConversation } from '../data/useConversations';
import { runCommand } from '../hooks/useCommands';
import { useConversationCursor } from '../hooks/useConversationCursor';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { usePlatform } from '../hooks/usePlatform';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { ConversationHeaderPresenter } from '../presenters/ConversationHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import { scopeLabel } from '../view/assistantShape';
import { ConversationComposerContainer } from './ConversationComposerContainer';
import { ConversationContainer } from './ConversationContainer';

/**
 * The Assistant page's right panel: the open conversation, as an issue's
 * Assistant tab shows it, with its follow-up box under it.
 */
export function AssistantPanelContainer() {
  const [cursor] = useConversationCursor();
  if (!cursor.current) {
    return (
      <MessagePresenter
        title="No conversation open"
        detail="Pick one in the list, or start a new one."
      />
    );
  }
  return <OpenConversation key={cursor.current} id={cursor.current} />;
}

function OpenConversation({ id }: { id: string }) {
  const { shortcutFor } = usePlatform();
  const linkFor = useIssueLinks();
  const read = useConversation(id);
  const phase = useLoaderVisible(read.status === 'loading');
  if (phase !== 'content') {
    return phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null;
  }
  const detail = read.data;
  if (!detail) {
    return (
      <MessagePresenter
        title="Conversation gone"
        detail="It was deleted. Pick another in the list."
      />
    );
  }
  const { conversation } = detail;
  const key = conversation.issueKey;
  // An issue's conversation is its own (made on first use); a general one is this.
  const place = key
    ? { issueKey: key, detail }
    : { issueKey: undefined, detail };
  return (
    <DetailPanelLayout
      name="conversation"
      header={
        <ConversationHeaderPresenter
          title={conversation.title}
          issueKey={key}
          keyLink={key ? linkFor(key) : undefined}
          scope={key ? undefined : scopeLabel(conversation.scope)}
          onDelete={() =>
            void runCommand('assistant.deleteConversation', undefined)
          }
          deleteShortcut={shortcutFor('assistant.deleteConversation')}
          leave={
            key
              ? {
                  // Its page, on its Assistant tab.
                  onOpenInTab: () =>
                    void runCommand('issue.openConversation', { key }),
                  onOpenInJira: () =>
                    void runCommand('issue.openInBrowser', { key }),
                  openInJiraShortcut: shortcutFor('issue.openInBrowser'),
                }
              : undefined
          }
        />
      }
      body={<ConversationContainer {...place} />}
      footer={<ConversationComposerContainer {...place} />}
    />
  );
}
