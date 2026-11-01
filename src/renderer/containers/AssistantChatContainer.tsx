import type { ConversationPlace } from '../../shared/conversation-place';
import type { ConversationSummary } from '../../shared/conversations';
import { useConversation } from '../data/useConversations';
import { useAssistantRecipes } from '../hooks/useAssistantRecipes';
import {
  ruleScope,
  showInSidebar,
  showNewChat,
  showSide,
} from '../hooks/useAssistantSide';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import {
  newChatSubject,
  startNewChat,
  useNewChatScope,
} from '../hooks/useNewChatScope';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { AssistantPageChatLayout } from '../layouts/AssistantPageChatLayout';
import { ConversationHeaderPresenter } from '../presenters/ConversationHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import { historyRow } from '../view/assistantPageShape';
import { conversationStarted } from '../view/conversationShape';
import { ConversationComposerContainer } from './ConversationComposerContainer';
import { ConversationContainer } from './ConversationContainer';

/**
 * The Assistant page's chat column: the open chat, or a new one (no
 * `summary`: ⌘N, or no chat yet). Its header (the list of chats' toggle,
 * the issue or title, New chat), then the same
 * conversation and box the side panel draws, at the page's measure. Until
 * something is asked the box sits in the start state, over the starter
 * cards, centred; after, under the thread. A new chat's question or
 * recipe starts a general chat with the scope `#` picked (`startNewChat`),
 * and `onStarted` opens it. Handles `assistant.moveToSidebar` (⇧⌘A, the
 * chat's menu, ⌘K), and
 * `assistant.recipes` through `useAssistantRecipes`, as the side panel.
 */
export function AssistantChatContainer({
  summary,
  historyOpen,
  onStarted,
  focusBox,
}: {
  /** None: a new chat. */
  summary?: ConversationSummary;
  /** The page's list of chats shows: its toggle in the header is pressed. */
  historyOpen: boolean;
  onStarted: (conversationId: string) => void;
  /** Just started from this page: the box under the thread takes focus. */
  focusBox?: boolean;
}) {
  const id = summary?.conversation.id;
  const { shortcutFor } = usePlatform();
  const linkFor = useIssueLinks();
  const turns = useStore('assistant.turns');
  const [{ about }] = useNewChatScope();
  const read = useConversation(id ?? '');
  const detail = id ? (read.data ?? null) : null;
  const view = summary && historyRow(summary, 0);
  const key = view?.issueKey;
  const scope = detail?.conversation.scope;
  const ruleId = scope?.kind === 'rule' ? scope.id : undefined;
  const place: ConversationPlace = detail?.conversation.issueKey
    ? { issueKey: detail.conversation.issueKey, detail }
    : {
        issueKey: undefined,
        detail,
        subject:
          ruleId && summary?.ruleName ? `“${summary.ruleName}”` : undefined,
      };
  const started = conversationStarted(turns, place);

  // Back next to its issue (an epic's chat: the epic); a rule's beside its
  // rule; a general chat goes back to the page it came from. A new chat
  // about an issue or epic goes to its side panel, still new.
  const moveToSidebar = () => {
    if (id && ruleId) {
      showInSidebar(id, ruleScope(ruleId).key);
      void runCommand('rules.edit', { id: ruleId });
      return;
    }
    const beside = id ? key : about.kind === 'myWork' ? undefined : about.key;
    if (id) showInSidebar(id, key ?? null);
    else if (beside) showNewChat(beside);
    else showSide('assistant');
    if (beside) void runCommand('issue.open', { key: beside });
    else void runCommand('nav.back', undefined);
  };
  useCommandHandler('assistant.moveToSidebar', moveToSidebar);

  // Recipes: `/`, ⌘K and the starter cards run one in this chat, or start
  // the new chat with it.
  const recipes = useAssistantRecipes({
    place: place.issueKey ? 'issue' : 'general',
    issueKey: place.issueKey,
    conversation: detail?.conversation,
    start: id
      ? undefined
      : (recipeId) =>
          void startNewChat({ recipeId }).then(
            (made) => made && onStarted(made),
          ),
    subject: id ? undefined : newChatSubject,
    onStarted: id ? undefined : onStarted,
  });

  const header = (
    <ConversationHeaderPresenter
      title={view?.title ?? 'New chat'}
      issueKey={key}
      type={ruleId ? undefined : view?.type}
      icon={ruleId ? 'rule' : undefined}
      keyLink={key ? linkFor(key) : undefined}
      onNew={() => void runCommand('assistant.newConversation', undefined)}
      newShortcut={shortcutFor('assistant.newConversation')}
      onDelete={
        id && detail
          ? () => void runCommand('assistant.deleteConversation', undefined)
          : undefined
      }
      deleteShortcut={shortcutFor('assistant.deleteConversation')}
      historyOpen={historyOpen}
      onToggleHistory={() =>
        void runCommand('assistant.toggleHistory', undefined)
      }
      historyShortcut={shortcutFor('assistant.toggleHistory')}
    />
  );

  const phase = useLoaderVisible(!!id && read.status === 'loading');
  if (phase !== 'content') {
    return (
      <AssistantPageChatLayout
        header={header}
        centred
        body={phase === 'loader' && <Loader size="page" label="Loading chat" />}
      />
    );
  }
  if (id && !detail) {
    return (
      <AssistantPageChatLayout
        header={header}
        centred
        body={
          <MessagePresenter
            title="Chat gone"
            detail="It was deleted. Pick another in the list."
          />
        }
      />
    );
  }
  const box = (
    <ConversationComposerContainer
      {...place}
      onStarted={onStarted}
      autoFocus={focusBox}
    />
  );
  return (
    <AssistantPageChatLayout
      header={header}
      centred={!started}
      body={
        <ConversationContainer
          {...place}
          page
          box={!started && box}
          starters={recipes.starters}
          onStarter={recipes.run}
        />
      }
      footer={started && box}
    />
  );
}
