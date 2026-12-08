import { useEffect } from 'react';
import {
  chatContext,
  chatScopeKey,
  chatStarted,
  keyIssue,
  keyScope,
  newChat,
} from '../../shared/assistant-chat';
import { chatPlace, contextOfKey } from '../../shared/conversation-place';
import {
  chatTarget,
  type ConversationDetail,
} from '../../shared/conversations';
import { scopeOfKey, type AssistantScope } from '../../shared/pages';
import { useConversation } from '../data/useConversations';
import {
  noteChatShown,
  requestChatFocus,
  updateAssistantChat,
  useAssistantChat,
} from './useAssistantChat';
import { useChatPanelKey } from './useChatPanelKey';
import { useChatTrail } from './useChatTrail';

/**
 * The window's chat (docs/assistant.md › Where it shows): the conversation
 * it shows, which stays put as the page changes, or a new chat about its
 * context (what ✦ pinned, else what the page shows: `chatContext`), which
 * its first question or skill starts it with. A chat that was deleted
 * gives way to a new one.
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

  // What it's about: its stored scope, else the new chat's context.
  const pageKey = useChatPanelKey();
  const context = fresh ? chatContext(state, pageKey) : null;
  // A chat tagging one issue (or with one picked) stays that issue's: its
  // trail, its box and its skills, as before its first ask.
  const key = conversation
    ? (chatScopeKey(conversation) ?? chatTarget(conversation))
    : context;
  const { trail, issue, isEpic, rule, keyRule } = useChatTrail(key);
  const level = trail.find((l) => l.current);
  // A side panel's kind of scope: an issue, an epic, a project, a rule;
  // several rows and a release are general chats about them.
  const kind = keyScope(key)?.kind;
  const scope: AssistantScope | null =
    key && (keyIssue(key) || kind === 'project' || kind === 'rule')
      ? scopeOfKey(key, isEpic)
      : null;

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
  // A new chat's box belongs to the new chat whatever its context, so its
  // words stay as the page changes; the context goes with its first ask.
  const contextOf = contextOfKey(context);
  const place = {
    ...chatPlace({
      detail,
      key: fresh ? null : key,
      conversationId: id ?? undefined,
      fresh,
      subject,
    }),
    ...(contextOf ? { context: contextOf } : {}),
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
    issueKey: keyIssue(key),
    /** A new chat's context key (`PAY-12`, `project:PAY`); none once asked. */
    context,
    /** The context's issue (summary, type, status), when it is one. */
    contextIssue: keyIssue(context) ? issue : undefined,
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
