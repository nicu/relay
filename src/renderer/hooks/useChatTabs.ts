import { useEffect, useMemo, useRef, useState } from 'react';
import { useConversations } from '../data/useConversations';
import {
  answeringIds,
  chatTabsView,
  nextAnswered,
} from '../view-models/chatTabs';
import { useAssistantChat } from './useAssistantChat';
import { useStore } from './useStore';

/**
 * The status bar's chat tabs (docs/assistant.md › Where it shows): each
 * open chat's title and mark (answering, needing you, an answer ready that
 * came while it wasn't shown), the one the floating chat shows, and
 * whether it shows the new chat.
 */
export function useChatTabs(shown: boolean) {
  const chat = useAssistantChat();
  const turns = useStore('assistant.turns');
  const chats = useConversations().data;
  const shownId = shown ? chat.conversationId : null;

  const [answered, setAnswered] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const answering = useMemo(() => answeringIds(turns), [turns]);
  const before = useRef(answering);
  useEffect(() => {
    setAnswered((now) => nextAnswered(now, before.current, answering, shownId));
    before.current = answering;
  }, [answering, shownId]);

  return {
    tabs: chatTabsView({ tabs: chat.tabs, chats, turns, answered }),
    /** The tab on: the chat the floating chat shows. */
    active: shownId,
    /** The floating chat shows the new chat. */
    newShown: shown && chat.conversationId === null,
  };
}
