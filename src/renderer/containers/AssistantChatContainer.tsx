import { chatScopeKey, newChatScopeKey } from '../../shared/assistant-chat';
import {
  type ConversationPlace,
  conversationStarted,
} from '../../shared/conversation-place';
import {
  chatTarget,
  type ConversationSummary,
} from '../../shared/conversations';
import { skillsPlaceOf } from '../../shared/skills';
import { useConversation } from '../data/useConversations';
import { useChatFollowsPage } from '../hooks/useChatFollowsPage';
import { useChatTrail } from '../hooks/useChatTrail';
import { useScopeQuestions } from '../hooks/useScopeQuestions';
import { useAssistantSkills } from '../hooks/useAssistantSkills';
import {
  boxHadFocus,
  chatShownLast,
  openChat,
  requestChatFocus,
  showChat,
} from '../hooks/useAssistantChat';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import type { useMenuButton } from '../hooks/useContextMenu';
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
import { ConversationComposerContainer } from './ConversationComposerContainer';
import { ConversationContainer } from './ConversationContainer';

/**
 * The Assistant page's chat column: the open chat, or a new one (no
 * `summary`: ⌘N, or no chat yet). Its header (the issue it is for, its
 * title dropping every chat, New chat), then the same
 * conversation and box the side panel draws, at the page's measure. Until
 * something is asked the box sits in the start state, over the starter
 * cards, centred; after, under the thread. A new chat's question or
 * skill starts a chat with the new chat's scope (`startNewChat`), about
 * what it tags, and `onStarted` opens it. Handles `assistant.open { size: 'float' }` (⇧⌘A, the
 * chat's menu, ⌘K), and
 * `assistant.skills` through `useAssistantSkills`, as the side panel.
 */
export function AssistantChatContainer({
  id,
  summary,
  history,
  onStarted,
  focusBox,
}: {
  /** The chat shown, by id (read here); none: a new chat. */
  id?: string;
  /** Its list row once read: a rule's chat's rule name. */
  summary?: ConversationSummary;
  /** Chats, the title's menu (`assistant.history`): open, and its button. */
  history: Pick<
    ReturnType<typeof useMenuButton<HTMLButtonElement>>,
    'open' | 'buttonRef'
  >;
  onStarted: (conversationId: string) => void;
  /** Just started from this page: the box under the thread takes focus. */
  focusBox?: boolean;
}) {
  const { shortcutFor } = usePlatform();
  const linkFor = useIssueLinks();
  const turns = useStore('assistant.turns');
  const [{ about }] = useNewChatScope();
  const read = useConversation(id ?? '');
  const detail = id ? (read.data ?? null) : null;
  // The chat as soon as either read has it: drawn from its id, never
  // waiting for the list.
  const conversation = detail?.conversation ?? summary?.conversation;
  // The one issue it is for, leading the header.
  const key = detail
    ? (chatTarget(detail.conversation) ?? undefined)
    : undefined;
  const scope = detail?.conversation.scope;
  const ruleId = scope?.kind === 'rule' ? scope.id : undefined;
  // What it's about: its scope's key, and its levels by name.
  const scopeKey = conversation
    ? chatScopeKey(conversation)
    : id
      ? null
      : newChatScopeKey(about);
  const { trail } = useChatTrail(scopeKey, false);
  const trailLevel = trail.find((l) => l.current);
  // A project by its name, as the trail says it.
  const named = trailLevel?.kind === 'project' ? trailLevel.label : undefined;
  // A rule's chat by its name; a new project chat says so above its box.
  const subject = () => {
    if (ruleId && summary?.ruleName) return `“${summary.ruleName}”`;
    if (id || about.kind === 'myWork') return undefined;
    return named ?? about.key;
  };
  const place: ConversationPlace = { detail, subject: subject() };
  const started = conversationStarted(turns, place);

  // Leaving the page another way: the window's chat shows the same chat.
  const pageChat = useChatFollowsPage(
    id,
    conversation ? chatScopeKey(conversation) : null,
  );
  // Back to the floating chat, showing this chat (as its tab), and to the
  // page it came from (a rule's chat: beside its rule); a new one comes
  // back as the floating chat's new chat.
  const moveToSidebar = () => {
    pageChat.handedBack();
    if (id && id === chatShownLast()) openChat();
    else showChat({ conversationId: id ?? null });
    requestChatFocus();
    // Back to the page it came from; a rule's chat beside its rule.
    if (ruleId)
      void runCommand('automation.edit', { kind: 'rule', id: ruleId });
    else void runCommand('nav.back', undefined);
  };

  // Its other size: floating over the page it came from.
  useCommandHandler('assistant.open', (params) => {
    if (params?.size === 'float' || params?.size === 'swap') moveToSidebar();
  });

  // Skills: `/`, ⌘K and the starter cards run one in this chat, or start
  // the new chat with it.
  const skills = useAssistantSkills({
    // A chat that tags issues offers their skills (one is picked for).
    place: skillsPlaceOf(null, detail?.conversation.tags),
    conversation: detail?.conversation,
    start: id
      ? undefined
      : (skillId) =>
          void startNewChat({ skillId }).then(
            (made) => made && onStarted(made),
          ),
    subject: id ? undefined : newChatSubject,
    onStarted: id ? undefined : onStarted,
  });

  // An epic's or a project's chat starts from its own questions.
  const scopeQuestions = useScopeQuestions(trailLevel, id, onStarted);

  // A rule's chat by its rule; blank until the chat is read.
  const title = () => {
    if (!id) return 'New chat';
    if (ruleId && summary?.ruleName) return summary.ruleName;
    if (!conversation) return '';
    return conversation.title || 'Untitled chat';
  };
  const header = (
    <ConversationHeaderPresenter
      // The chat's own title, as its other places show it; the key leads.
      title={title()}
      issueKey={key}
      icon={ruleId ? 'rule' : undefined}
      keyLink={key ? linkFor(key) : undefined}
      onNew={() => void runCommand('assistant.new', undefined)}
      newShortcut={shortcutFor('assistant.new')}
      onDelete={
        id && detail
          ? () => void runCommand('assistant.deleteChat', undefined)
          : undefined
      }
      deleteShortcut={shortcutFor('assistant.deleteChat')}
      historyOpen={history.open}
      historyRef={history.buttonRef}
      onHistory={() => void runCommand('assistant.history', undefined)}
      onFloat={moveToSidebar}
      floatShortcut={shortcutFor('assistant.open#swap')}
    />
  );

  const phase = useLoaderVisible(!!id && read.status === 'loading');
  if (phase !== 'content') {
    return (
      <AssistantPageChatLayout
        header={header}
        centred
        body={
          phase === 'loader' && <Loader size="page" label="Loading chat…" />
        }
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
            title="This chat was deleted"
            detail="Pick another from the chats above."
          />
        }
      />
    );
  }
  const box = (
    <ConversationComposerContainer
      {...place}
      skills={skills.menu}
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
          starters={scopeQuestions?.starters ?? skills.starters}
          onStarter={scopeQuestions?.onStarter ?? skills.run}
        />
      }
      footer={started && box}
    />
  );
}
