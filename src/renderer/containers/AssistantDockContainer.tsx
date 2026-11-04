import type { PointerEvent } from 'react';
import { chatState } from '../../shared/assistant';
import type { ConversationSummary } from '../../shared/conversations';
import type { AssistantScope } from '../../shared/pages';
import { useChatCommands } from '../hooks/useChatCommands';
import { useAnswerStatus } from '../hooks/useAnswerStatus';
import { boxHadFocus } from '../hooks/useAssistantChat';
import { useChatEscape } from '../hooks/useChatEscape';
import { useChatFocus } from '../hooks/useChatFocus';
import { useChatPlaceMenu } from '../hooks/useChatPlaceMenu';
import { useChatStarters } from '../hooks/useChatStarters';
import { useChatTabViews } from '../hooks/useChatTabViews';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useWindowChat } from '../hooks/useWindowChat';
import { AssistantChatLayout } from '../layouts/AssistantChatLayout';
import { AssistantChatMarkPresenter } from '../presenters/AssistantChatMarkPresenter';
import { AssistantChatHeadPresenter } from '../presenters/AssistantChatHeadPresenter';
import { ConversationComposerContainer } from './ConversationComposerContainer';
import { ConversationContainer } from './ConversationContainer';

/**
 * The window's chat (reference/assistant-sticky), docked under the side
 * panel's details or floating over the page: one component, the same
 * conversation in either. Its head (its tabs, each with its pin; Chats,
 * New chat, ⋯ for where it shows, Close), the thread (its starter cards
 * while empty), and the ask box with its scope chip. Each chat stands
 * alone: another issue comes in by `#` in the box. ⌘J focuses its box;
 * Esc in the box leaves it for the chat, and Esc there closes it, focus
 * going back where it was. A polite status says when an answer starts and
 * is ready. Handles the shown chat's commands through `useChatCommands`,
 * and `assistant.recipes` through `useChatStarters`.
 */
export function AssistantDockContainer({
  selection,
  place,
  onDragStart,
}: {
  /** What the page has selected (`pageScope`). */
  selection: AssistantScope | null;
  place: 'dock' | 'float';
  /** Floating: a press on its head starts a drag. */
  onDragStart?: (event: PointerEvent<HTMLDivElement>) => void;
}) {
  const { shortcutFor } = usePlatform();
  const chat = useWindowChat(selection);
  const { place: where } = chat;
  const starters = useChatStarters(chat);
  const { ref: panelRef, leaveBox } = useChatEscape();
  useChatFocus(panelRef);
  const status = useAnswerStatus(chat.conversation?.id);
  const level = chat.trail.find((l) => l.current);
  const tabs = useChatTabViews(chat);

  // Chats: each with its state, as the Assistant page's rows.
  const turns = useStore('assistant.turns');
  const markOf = (row: ConversationSummary) => {
    const state = chatState(turns, row.conversation.id, row.hasDraft);
    return state || row.handoff ? (
      <AssistantChatMarkPresenter state={state} />
    ) : undefined;
  };
  const history = useChatCommands(chat, markOf);
  const more = useChatPlaceMenu(place);

  return (
    <AssistantChatLayout
      name={`assistant:${chat.key ?? 'general'}`}
      label={`Assistant, ${level?.hint ?? level?.label ?? 'general'}`}
      status={status}
      panelRef={panelRef}
      head={
        <AssistantChatHeadPresenter
          tabs={tabs}
          pinShortcut={shortcutFor('assistant.togglePin')}
          onTab={(tab) =>
            void runCommand('assistant.showTab', { index: tab.index })
          }
          onPin={(tab) =>
            void (tab.index === null
              ? runCommand('assistant.togglePin', undefined)
              : runCommand('assistant.unpinTab', { index: tab.index }))
          }
          moreRef={more.buttonRef}
          moreOpen={more.open}
          onMore={more.show}
          historyRef={history.buttonRef}
          historyOpen={history.open}
          onHistory={() => void runCommand('assistant.history', undefined)}
          onNew={() => void runCommand('assistant.newSidebarChat', undefined)}
          onMinimise={
            place === 'float'
              ? () => void runCommand('assistant.minimise', undefined)
              : undefined
          }
          onClose={() => void runCommand('assistant.close', undefined)}
          closeShortcut="Esc"
          onDragStart={onDragStart}
        />
      }
      messages={
        // The tab says what it's about; the box's placeholder repeats it.
        <ConversationContainer
          {...where}
          {...starters}
          heading="What would you like to know?"
        />
      }
      composer={
        <ConversationComposerContainer
          {...where}
          contextChip
          // A chat started under the box draws it again: focus stays.
          autoFocus={boxHadFocus()}
          onStarted={chat.keepShown}
          onEscape={leaveBox}
        />
      }
    />
  );
}
