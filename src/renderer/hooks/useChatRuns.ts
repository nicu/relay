import { useEffect, useMemo, useRef, useState } from 'react';
import { useConversations } from '../data/useConversations';
import {
  answeringIds,
  chatRunsView,
  nextAnswered,
} from '../view-models/chatRuns';
import { reopenRuns } from '../../shared/assistant-chat';
import { updateAssistantChat, useAssistantChat } from './useAssistantChat';
import { useStore } from './useStore';

/**
 * The status bar's runs (docs/assistant.md › Where it shows): the chats
 * the Assistant is answering in, waiting on you in, or has an answer you
 * haven't seen in, each its title and mark, but those closed with ×; the
 * one the floating chat shows; and `seen`, an answer dismissed unopened.
 */
export function useChatRuns(shown: boolean) {
  const chat = useAssistantChat();
  const turns = useStore('assistant.turns');
  const shownId = shown ? chat.conversationId : null;

  const [answered, setAnswered] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const answering = useMemo(() => answeringIds(turns), [turns]);
  // Only the chats that can be runs: those with a turn or an unseen
  // answer, and any with a draft waiting (never every chat).
  const candidates = useMemo(
    () =>
      [
        ...new Set([
          ...Object.values(turns ?? {}).map((turn) => turn.conversationId),
          ...answered,
        ]),
      ].sort(),
    [turns, answered],
  );
  const chats = useConversations({ runs: candidates }).data;
  const before = useRef(answering);
  useEffect(() => {
    // Read now: the updater may run after `before` has moved on, and would
    // then see no chat finish.
    const was = before.current;
    setAnswered((now) => nextAnswered(now, was, answering, shownId));
    // A closed chat answering again (a rule's turn, a follow-up): its tab
    // comes back.
    const started = new Set([...answering].filter((id) => !was.has(id)));
    if (started.size > 0)
      updateAssistantChat((now) => reopenRuns(now, started));
    before.current = answering;
  }, [answering, shownId]);

  return {
    runs: chatRunsView({ chats, turns, answered, closed: chat.closed }),
    /** The run on: the chat the floating chat shows. */
    active: shownId,
    /** An answer marked seen without opening its chat. */
    seen: (id: string) =>
      setAnswered((now) => {
        const next = new Set(now);
        next.delete(id);
        return next;
      }),
  };
}
