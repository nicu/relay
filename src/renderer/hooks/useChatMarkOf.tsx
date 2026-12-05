import { chatState } from '../../shared/assistant';
import type { ConversationSummary } from '../../shared/conversations';
import { AssistantChatMarkPresenter } from '../presenters/AssistantChatMarkPresenter';
import { useStore } from './useStore';

/**
 * A chat's state in the Chats menu (`MenuEntry.status`): writing, needs
 * you, answer ready, or handed to another app; nothing while it rests.
 */
export function useChatMarkOf() {
  const turns = useStore('assistant.turns');
  return (row: ConversationSummary) => {
    const state = chatState(turns, row.conversation.id, row.hasDraft);
    return state || row.handoff ? (
      <AssistantChatMarkPresenter state={state} />
    ) : undefined;
  };
}
