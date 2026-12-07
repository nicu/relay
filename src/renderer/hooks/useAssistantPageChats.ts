import { useEffect, useEffectEvent, useRef } from 'react';
import {
  opensOnNewChat,
  type ConversationSummary,
} from '../../shared/conversations';
import { useConversations } from '../data/useConversations';
import { useMutation } from '../data/useMutation';
import { chatPaletteSelection } from '../view-models/assistantHistory';
import { useChatMenu } from './useChatMenu';
import { useCommandHandler } from './useCommands';
import { useConversationCursor } from './useConversationCursor';
import { usePaletteContext } from './usePaletteContext';

/**
 * The Assistant page's chat and which one is open: the cursor's (read by
 * its id alone), else the newest; the title's menu of every chat (Chats,
 * `assistant.history`, `useChatMenu`: the pick opens here), starting and
 * deleting (`assistant.new`, `assistant.deleteChat`). A chat started here
 * stays open while the reads catch up. Never reads every chat.
 */
export function useAssistantPageChats() {
  const [cursor, setCursor] = useConversationCursor();
  const { current: cursorId, composing } = cursor;
  const opened = useConversations({ ids: cursorId ? [cursorId] : [] });
  // The newest two: where to start, and where to go after deleting one.
  const newest = useConversations(undefined, 2);
  // Its row, once read; the chat itself draws from the id meanwhile.
  const current = cursorId
    ? opened.data?.find((c) => c.conversation.id === cursorId)
    : undefined;
  const open = (id: string | null) =>
    setCursor({ current: id, composing: false });

  // A chat opened from elsewhere (Open in main area, an Inbox item) ends
  // the new chat.
  const shownId = useRef(cursorId);
  useEffect(() => {
    if (shownId.current === cursorId) return;
    shownId.current = cursorId;
    if (cursorId && composing) setCursor({ composing: false });
  }, [cursorId, composing, setCursor]);

  // A chat just started here: open at once, its box focused, and kept open
  // until its read has it.
  const started = useRef<string | null>(null);
  const openStarted = (id: string) => {
    started.current = id;
    open(id);
  };
  const justStarted = !!cursorId && cursorId === started.current;
  useEffect(() => {
    if (current && current.conversation.id === started.current)
      started.current = null;
  }, [current]);

  // No chat open: the newest. The open one gone (deleted elsewhere): the
  // newest other; not while one just started here hasn't reached its read.
  const moveOn = useEffectEvent(() => {
    if (composing || newest.status !== 'ready') return;
    if (cursorId) {
      if (opened.status !== 'ready' || current) return;
      if (cursorId === started.current) return;
    }
    const next = newest.data?.find((c) => c.conversation.id !== cursorId);
    if (next || cursorId) setCursor({ current: next?.conversation.id ?? null });
  });
  useEffect(
    () => moveOn(),
    [cursorId, current, opened.status, newest.status, newest.data, composing],
  );

  // Opening the page on a chat left over an hour ago: a new chat instead
  // (`opensOnNewChat`), checked once per visit, when the chat is read.
  const checked = useRef(false);
  const checkStale = useEffectEvent(() => {
    if (checked.current) return;
    // Not read yet: wait for it. Composing, or one just started: nothing to do.
    const settled = composing || (!!cursorId && cursorId === started.current);
    const read = cursorId ? opened.status : newest.status;
    if (!settled && read !== 'ready') return;
    checked.current = true;
    if (settled) return;
    const chat = cursorId ? current : newest.data?.[0];
    if (!chat || !opensOnNewChat(chat, Date.now())) return;
    // The newest picked meanwhile (`moveOn`) isn't one opened from
    // elsewhere: the new chat stays.
    shownId.current = chat.conversation.id;
    setCursor({ composing: true });
  });
  useEffect(
    () => checkStale(),
    [cursorId, current, opened.status, newest.status, newest.data, composing],
  );

  usePaletteContext(chatPaletteSelection(current));

  // ── Delete (`assistant.deleteChat`, ⌘⌫): on to the newest other ──
  const remove = useMutation('conversationDelete');
  const deleteConversation = (summary: ConversationSummary | undefined) => {
    if (!summary) return;
    const { id } = summary.conversation;
    const next = newest.data?.find((c) => c.conversation.id !== id);
    void remove.run({ ids: [id], reopen: id });
    open(next ? next.conversation.id : null);
  };
  useCommandHandler(
    'assistant.deleteChat',
    () => deleteConversation(current),
    !!current && !composing,
  );

  // ── New chat (`assistant.new`, ⌘N here) ─────────────────────
  useCommandHandler('assistant.new', () => setCursor({ composing: true }));

  const composingNow =
    composing ||
    (!cursorId && newest.status === 'ready' && !newest.data?.length);

  // ── Chats (`assistant.history`): the title's menu ─────────────
  const history = useChatMenu();
  useCommandHandler(
    'assistant.history',
    () =>
      void history.show({
        shownId: composingNow ? undefined : (cursorId ?? undefined),
        onPick: (picked) => open(picked.conversation.id),
      }),
  );

  return {
    /** The chat open, by id: drawn at once, before its row is read. */
    shownId: composingNow ? null : cursorId,
    current,
    openStarted,
    justStarted,
    history,
    composing: composingNow,
  };
}
