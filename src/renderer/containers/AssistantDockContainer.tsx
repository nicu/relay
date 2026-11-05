import type { PointerEvent, ReactNode } from 'react';
import { chatState } from '../../shared/assistant';
import type { ConversationSummary } from '../../shared/conversations';
import { useChatCommands } from '../hooks/useChatCommands';
import { useAnswerStatus } from '../hooks/useAnswerStatus';
import { boxHadFocus, useChatPrefill } from '../hooks/useAssistantChat';
import { useChatEscape } from '../hooks/useChatEscape';
import { useChatPanelKey } from '../hooks/useChatPanelKey';
import { useChatFocus } from '../hooks/useChatFocus';
import { useChatPlaceMenu } from '../hooks/useChatPlaceMenu';
import { useChatStarters } from '../hooks/useChatStarters';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { useWindowChat } from '../hooks/useWindowChat';
import { AssistantChatLayout } from '../layouts/AssistantChatLayout';
import { AssistantChatMarkPresenter } from '../presenters/AssistantChatMarkPresenter';
import { AssistantChatHeadPresenter } from '../presenters/AssistantChatHeadPresenter';
import { SideSwitchHeaderPresenter } from '../presenters/SideSwitchHeaderPresenter';
import { ConversationComposerContainer } from './ConversationComposerContainer';
import { ConversationContainer } from './ConversationContainer';

/**
 * The window's chat (reference/assistant-sticky), docked under the side
 * panel's details or floating over the page: one component, the same
 * conversation in either, which stays put as the page changes. Its head
 * (the chat's title; Chats, New chat, ⋯ for where it shows, Close), the
 * thread (its starter cards while empty), and the ask box, which takes the
 * `#KEY` ✦ puts there (`assistant.chatAbout`). A chat is about what's
 * tagged in it. ⌘J focuses its box; Esc in the box leaves it for the chat,
 * and Esc there closes it, focus going back where it was. A polite status
 * says when an answer starts and is ready. Handles the shown chat's
 * commands through `useChatCommands`, and `assistant.recipes` through
 * `useChatStarters`.
 */
export function AssistantDockContainer({
  place,
  sideSwitch,
  onDragStart,
}: {
  place: 'dock' | 'tab' | 'float';
  /** As the side panel's tab: the panel's switch, over the chat's head. */
  sideSwitch?: ReactNode;
  /** Floating: a press on its head starts a drag. */
  onDragStart?: (event: PointerEvent<HTMLDivElement>) => void;
}) {
  // What the side panel shows: Chats lists the chats about it first.
  const panelKey = useChatPanelKey();
  const chat = useWindowChat();
  const { place: where } = chat;
  const { recipes, ...starters } = useChatStarters(chat);
  const { ref: panelRef, leaveBox } = useChatEscape();
  useChatFocus(panelRef);
  const status = useAnswerStatus(chat.conversation?.id);
  const level = chat.trail.find((l) => l.current);
  const [prefill, prefilled] = useChatPrefill();

  // Chats: each with its state, as the Assistant page's rows.
  const turns = useStore('assistant.turns');
  const markOf = (row: ConversationSummary) => {
    const state = chatState(turns, row.conversation.id, row.hasDraft);
    return state || row.handoff ? (
      <AssistantChatMarkPresenter state={state} />
    ) : undefined;
  };
  const history = useChatCommands(chat, panelKey, markOf);
  const more = useChatPlaceMenu(place);

  return (
    <AssistantChatLayout
      name={`assistant:${chat.key ?? 'general'}`}
      label={`Assistant, ${level?.hint ?? level?.label ?? 'general'}`}
      status={status}
      panelRef={panelRef}
      top={sideSwitch && <SideSwitchHeaderPresenter sideSwitch={sideSwitch} />}
      head={
        <AssistantChatHeadPresenter
          title={chat.title}
          moreRef={more.buttonRef}
          moreOpen={more.open}
          onMore={more.show}
          historyRef={history.buttonRef}
          historyOpen={history.open}
          onHistory={() => void runCommand('assistant.history', undefined)}
          onNew={() => void runCommand('assistant.newSidebarChat', undefined)}
          splitTab={
            place === 'float'
              ? undefined
              : {
                  tab: place === 'tab',
                  onToggle: () =>
                    void runCommand('assistant.toggleTab', undefined),
                }
          }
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
          recipes={recipes}
          // A chat started under the box draws it again: focus stays.
          autoFocus={boxHadFocus()}
          prefill={prefill}
          onPrefilled={prefilled}
          onStarted={chat.keepShown}
          onEscape={leaveBox}
        />
      }
    />
  );
}
