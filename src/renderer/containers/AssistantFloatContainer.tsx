import { dropContext, keyIssue, keyScope } from '../../shared/assistant-chat';
import { issueRowBase } from '../view-models/issueRow';
import { useAnswerStatus } from '../hooks/useAnswerStatus';
import {
  boxHadFocus,
  requestChatFocus,
  updateAssistantChat,
} from '../hooks/useAssistantChat';
import { useChatEscape } from '../hooks/useChatEscape';
import { useChatFocus } from '../hooks/useChatFocus';
import { useChatPanelKey } from '../hooks/useChatPanelKey';
import { useChatStarters } from '../hooks/useChatStarters';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { bindingLabel } from '../../shared/keymap';
import { usePlatform } from '../hooks/usePlatform';
import { useWindowChat } from '../hooks/useWindowChat';
import { AssistantChatLayout } from '../layouts/AssistantChatLayout';
import { AssistantChatHeadPresenter } from '../presenters/AssistantChatHeadPresenter';
import { ChatContextPresenter } from '../presenters/ChatContextPresenter';
import { ConversationComposerContainer } from './ConversationComposerContainer';
import { ConversationContainer } from './ConversationContainer';

/**
 * The window's floating chat, over the page above the status bar: the
 * conversation its tab shows, or a new chat. Its head (the chat's title;
 * Minimise into its tab, Open as a page, Close), the thread (its starter
 * cards while empty), and the ask box, with a new chat's context over it
 * (what ✦ pinned, else what the page shows: its first question starts
 * the chat about it). ⌘J focuses its box; Esc in the box leaves it for the
 * chat, and Esc there folds it into its tab, focus going back where it
 * was. A polite status says when an answer starts and is ready. Handles
 * `assistant.skills` through `useChatStarters`.
 */
export function AssistantFloatContainer() {
  const { shortcutFor, platform } = usePlatform();
  const chat = useWindowChat();
  const { place: where } = chat;
  const { skills, ...starters } = useChatStarters(chat);
  const { ref: panelRef, leaveBox } = useChatEscape();
  useChatFocus(panelRef);
  const status = useAnswerStatus(chat.conversation?.id);
  const level = chat.trail.find((l) => l.current);

  const context = chat.context;
  const contextIssue = chat.contextIssue;
  const pageKey = useChatPanelKey();
  // ×: none until the page shows something else, or ✦ pins one.
  useCommandHandler(
    'assistant.dropContext',
    () => {
      updateAssistantChat((now) => dropContext(now, pageKey));
      requestChatFocus();
    },
    !!context,
  );
  const scope = keyScope(context);
  const row = contextIssue && issueRowBase(contextIssue);
  const one = keyIssue(context);
  const contextKind = scope
    ? scope.kind === 'rule' || scope.kind === 'release'
      ? scope.kind
      : 'project'
    : one
      ? 'issue'
      : 'issues';
  const contextChip = context ? (
    <ChatContextPresenter
      kind={contextKind}
      issueKey={one}
      type={row?.type}
      status={row?.status}
      label={one ? row?.summary : level?.label}
      onRemove={() => void runCommand('assistant.dropContext', undefined)}
    />
  ) : undefined;

  return (
    <AssistantChatLayout
      name={`assistant:${chat.key ?? 'general'}`}
      label={`Assistant, ${level?.hint ?? level?.label ?? 'general'}`}
      status={status}
      panelRef={panelRef}
      head={
        <AssistantChatHeadPresenter
          title={chat.title}
          onMinimize={() => void runCommand('assistant.minimize', undefined)}
          minimiseShortcut={bindingLabel('Escape', platform)}
          onExpand={() => void runCommand('assistant.open', { size: 'page' })}
          expandShortcut={shortcutFor('assistant.open#swap')}
          onClose={() => void runCommand('assistant.close', undefined)}
        />
      }
      messages={
        // The head says what it is; the box's placeholder what it's about.
        <ConversationContainer
          {...where}
          {...starters}
          heading="What would you like to know?"
        />
      }
      composer={
        <ConversationComposerContainer
          {...where}
          skills={skills}
          contextChip={contextChip}
          // A chat started under the box draws it again: focus stays.
          autoFocus={boxHadFocus()}
          onStarted={chat.keepShown}
          onEscape={leaveBox}
        />
      }
    />
  );
}
