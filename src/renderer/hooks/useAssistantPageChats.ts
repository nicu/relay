import { useEffect, useEffectEvent, useMemo, useRef } from 'react';
import { neighbourOf } from '../../shared/conversation-place';
import {
  newestChatId,
  orderedChats,
  type ConversationFilter,
  type ConversationSummary,
} from '../../shared/conversations';
import {
  useConversationHistory,
  useConversations,
} from '../data/useConversations';
import { useMutation } from '../data/useMutation';
import { chatPaletteSelection } from '../view-models/assistantHistory';
import { useCommandHandler } from './useCommands';
import { useConversationCursor } from './useConversationCursor';
import { usePaletteContext } from './usePaletteContext';

/**
 * The Assistant page's chats and which one is open: the list (filtered by
 * `query`), the cursor, starting and deleting (`assistant.newConversation`,
 * `assistant.deleteConversation`). A chat started here stays open while the
 * list catches up.
 */
export function useAssistantPageChats(query: string) {
  const [cursor, setCursor] = useConversationCursor();
  const text = query.trim();
  const params = useMemo<ConversationFilter | undefined>(
    () => (text ? { text } : undefined),
    [text],
  );
  const conversations = useConversationHistory(params);
  const everything = useConversations();
  const all = useMemo(() => everything.data ?? [], [everything.data]);
  const roots = useMemo(() => conversations.data ?? [], [conversations.data]);
  const ordered = useMemo(() => orderedChats(roots), [roots]);

  const current = all.find((s) => s.conversation.id === cursor.current);
  const open = (id: string | null) =>
    setCursor({ current: id, composing: false });

  // A chat opened from elsewhere (Open in main area, an Inbox item) ends
  // the new chat.
  // (`cursor` is state; its `current` is the open chat's id, not a ref's.)
  const { current: cursorId, composing } = cursor;
  const shownId = useRef(cursorId);
  useEffect(() => {
    if (shownId.current === cursorId) return;
    shownId.current = cursorId;
    if (cursorId && composing) setCursor({ composing: false });
  }, [cursorId, composing, setCursor]);

  // A chat just started here, until the list has it.
  const started = useRef<string | null>(null);
  const openStarted = (id: string) => {
    started.current = id;
    open(id);
  };
  // Reached: its chat mounts with the box focused, to type the next.
  const justStarted =
    !!started.current && current?.conversation.id === started.current;
  if (justStarted) started.current = null;

  // Start on the newest chat, and move on when the open one is gone
  // (deleted): not when the search hides it, nor while a chat just started
  // here hasn't reached the list yet.
  const moveOn = useEffectEvent(() => {
    if (everything.status !== 'ready' || composing) return;
    if (cursorId && cursorId === started.current) return;
    if (!current) setCursor({ current: newestChatId(all) });
  });
  useEffect(() => moveOn(), [current, all, everything.status, composing]);

  usePaletteContext(chatPaletteSelection(current));

  // ── Delete (`assistant.deleteConversation`, ⌘⌫) ─────────────────────
  const remove = useMutation('conversationDelete');
  const deleteConversation = (summary: ConversationSummary | undefined) => {
    if (!summary) return;
    const next = neighbourOf(ordered, ordered.indexOf(summary));
    void remove.run({
      ids: [summary.conversation.id],
      reopen: summary.conversation.id,
    });
    open(next ? next.conversation.id : null);
  };
  useCommandHandler(
    'assistant.deleteConversation',
    () => deleteConversation(current),
    !!current && !cursor.composing,
  );

  // ── New chat (`assistant.newConversation`, ⌘N here) ─────────────────
  useCommandHandler('assistant.newConversation', () =>
    setCursor({ composing: true }),
  );

  return {
    cursor,
    conversations,
    /** Any chats at all, whatever the search. */
    anyChats: all.length > 0,
    roots,
    current,
    open,
    openStarted,
    justStarted,
    composing: cursor.composing || (everything.status === 'ready' && !current),
  };
}
