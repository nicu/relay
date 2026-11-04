import { useEffect } from 'react';
import {
  chatScopeKey,
  chatStarted,
  keyScope,
  newChat,
} from '../../shared/assistant-chat';
import { chatPlace } from '../../shared/conversation-place';
import type { ConversationDetail } from '../../shared/conversations';
import { scopeOfKey, type AssistantScope } from '../../shared/pages';
import { useConversation } from '../data/useConversations';
import {
  noteChatShown,
  requestChatFocus,
  updateAssistantChat,
  useAssistantChat,
} from './useAssistantChat';
import { useChatTrail } from './useChatTrail';

/**
 * The window's chat (docs/assistant.md › Where it shows): the conversation
 * it shows, which stays put as the page changes, or a new chat (about its
 * `newScope`, a project's or a rule's, or about nothing yet). A chat that
 * was deleted gives way to a new one.
 */
export function useWindowChat() {
  const state = useAssistantChat();
  const id = state.conversationId;
  const read = useConversation(id ?? '');
  const gone = !!id && read.status === 'ready' && !read.data;
  useEffect(() => {
    if (!gone) return;
    updateAssistantChat((now) =>
      now.conversationId === id ? newChat(now) : now,
    );
  }, [gone, id]);
  const fresh = !id || gone;
  const detail: ConversationDetail | null = fresh ? null : (read.data ?? null);
  const conversation = detail?.conversation;
  const loading = !fresh && read.status === 'loading';

  // What it's about: its stored scope, else the new chat's.
  const key = conversation ? chatScopeKey(conversation) : state.newScope;
  const { trail, issue, isEpic, rule, keyRule } = useChatTrail(
    key,
    conversation?.scope?.kind === 'epic',
  );
  const level = trail.find((l) => l.current);
  const scope: AssistantScope | null = key ? scopeOfKey(key, isEpic) : null;

  // What the start state and the box name: a rule, a project.
  // An epic by its name, as its trail says it.
  const namedLevel =
    level?.kind === 'project' || level?.kind === 'epic'
      ? level.label
      : undefined;
  const subject =
    rule && keyRule
      ? `“${rule.name}”`
      : (namedLevel ??
        (level?.kind === 'general' ? 'your Jira work' : undefined));
  const place = {
    ...chatPlace({
      detail,
      key,
      conversationId: id ?? undefined,
      fresh,
      subject,
    }),
    ...(isEpic ? { epic: true } : {}),
  };

  // Asked in: the chat it made shows from now on, its box still focused
  // as the chat's place changes under it.
  const keepShown = (made: string) => {
    updateAssistantChat((now) => chatStarted(now, made));
    requestChatFocus();
  };

  // What the page's chat compares itself with (Move to sidebar, leaving it).
  const shownId = conversation?.id ?? null;
  useEffect(() => {
    if (state.open) noteChatShown(shownId);
  }, [shownId, state.open]);
  return {
    state,
    key,
    scope,
    issueKey: key && !keyScope(key) ? key : undefined,
    rule,
    conversation,
    detail,
    fresh,
    loading,
    subject,
    place,
    trail,
    /** The chat's title: its conversation's, or `New chat`. */
    title: conversation?.title || 'New chat',
    issueType: issue?.type,
    keepShown,
  };
}

export type WindowChat = ReturnType<typeof useWindowChat>;
