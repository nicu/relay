import {
  chatScopeKey,
  newChatScopeKey,
  type ChatPlace,
} from '../../shared/assistant-chat';
import {
  type ConversationPlace,
  conversationStarted,
} from '../../shared/conversation-place';
import type { ConversationSummary } from '../../shared/conversations';
import { useConversation } from '../data/useConversations';
import { useChatFollowsPage } from '../hooks/useChatFollowsPage';
import { useChatPlaceMenu } from '../hooks/useChatPlaceMenu';
import { useChatTrail } from '../hooks/useChatTrail';
import { useScopeQuestions } from '../hooks/useScopeQuestions';
import { useAssistantRecipes } from '../hooks/useAssistantRecipes';
import {
  boxHadFocus,
  chatShownLast,
  openChat,
  requestChatFocus,
  showChat,
} from '../hooks/useAssistantChat';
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
import { historyRow } from '../view-models/assistantHistory';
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
  // What it's about: its scope's key, and its levels by name.
  const scopeKey = summary
    ? chatScopeKey(summary.conversation)
    : newChatScopeKey(about);
  const { trail } = useChatTrail(
    scopeKey,
    // A picked chat's own group; the new chat's `#` pick only while new.
    summary ? summary.group === 'epics' : about.kind === 'epic',
  );
  const trailLevel = trail.find((l) => l.current);
  // An epic or a project by its name, as the trail says it.
  const named =
    trailLevel?.kind === 'epic' || trailLevel?.kind === 'project'
      ? trailLevel.label
      : undefined;
  // A rule's chat by its name; a new chat about what `#` picked says so
  // above its box too.
  const generalSubject = () => {
    if (ruleId && summary?.ruleName) return `“${summary.ruleName}”`;
    if (id || about.kind === 'myWork') return undefined;
    return named ?? about.key;
  };
  const place: ConversationPlace = detail?.conversation.issueKey
    ? {
        issueKey: detail.conversation.issueKey,
        detail,
        ...(named ? { subject: named } : {}),
      }
    : {
        issueKey: undefined,
        detail,
        subject: generalSubject(),
      };
  const started = conversationStarted(turns, place);

  // Leaving the page another way: the window's chat shows the same chat.
  const pageChat = useChatFollowsPage(
    id,
    summary ? chatScopeKey(summary.conversation) : null,
  );
  // Back to the window's chat, docked unless told otherwise, and to the
  // page it came from (a rule's chat: beside its rule). A chat asked in
  // comes back as a pinned tab; a new one on the tab it left from.
  const moveToSidebar = (to: ChatPlace = 'dock') => {
    pageChat.handedBack();
    // The chat the window shows already: as it was (pinned or not).
    // Another chat asked in: a pinned tab. A new one: the tab it left.
    if (id && id === chatShownLast()) openChat(to);
    else if (id) showChat({ key: scopeKey, conversationId: id }, to);
    else openChat(to);
    requestChatFocus();
    if (to === 'dock') void runCommand('view.showInspector', undefined);
    // Back to the page it came from; a rule's chat beside its rule.
    if (ruleId) void runCommand('rules.edit', { id: ruleId });
    else void runCommand('nav.back', undefined);
  };

  useCommandHandler('assistant.moveToSidebar', () => moveToSidebar());
  const more = useChatPlaceMenu('page', {
    dock: () => moveToSidebar('dock'),
    float: () => moveToSidebar('float'),
  });

  // Recipes: `/`, ⌘K and the starter cards run one in this chat, or start
  // the new chat with it.
  const recipes = useAssistantRecipes({
    // A new chat about an issue picked with `#` starts from its recipes.
    place:
      place.issueKey || (!id && about.kind === 'issue') ? 'issue' : 'general',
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

  // An epic's or a project's chat starts from its own questions.
  const scopeQuestions = useScopeQuestions(trailLevel, id, onStarted);

  const header = (
    <ConversationHeaderPresenter
      // The chat's own title, as its other places show it; the key leads.
      title={summary?.conversation.title || view?.title || 'New chat'}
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
      moreRef={more.buttonRef}
      moreOpen={more.open}
      onMore={more.show}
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
      // Just started here, or its box had focus as the chat was made.
      autoFocus={focusBox || boxHadFocus()}
    />
  );
  return (
    <AssistantPageChatLayout
      label={`Assistant, ${trailLevel?.hint ?? trailLevel?.label ?? 'general'}`}
      header={header}
      centred={!started}
      body={
        <ConversationContainer
          {...place}
          page
          box={!started && box}
          starters={scopeQuestions?.starters ?? recipes.starters}
          onStarter={scopeQuestions?.onStarter ?? recipes.run}
        />
      }
      footer={started && box}
    />
  );
}
