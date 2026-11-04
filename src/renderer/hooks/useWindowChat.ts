import { useEffect } from 'react';
import {
  activeTab,
  chatScopeKey,
  chatStarted,
  chatTabs,
  keyScope,
  shownChat,
  type ChatPin,
} from '../../shared/assistant-chat';
import { chatPlace } from '../../shared/conversation-place';
import type { ConversationDetail } from '../../shared/conversations';
import { scopeOfKey, type AssistantScope } from '../../shared/pages';
import {
  useConversation,
  useConversations,
  useIssueConversation,
} from '../data/useConversations';
import {
  noteChatShown,
  requestChatFocus,
  updateAssistantChat,
  useAssistantChat,
} from './useAssistantChat';
import { useChatTrail } from './useChatTrail';

/**
 * The window's chat (docs/assistant.md › Where it shows): its tabs (the
 * pinned chats, then the selection's), and the chat of the tab shown: a
 * pinned one, else the selection's newest (a new one after New chat). A
 * pinned chat that was deleted falls back to its scope's newest.
 */
export function useWindowChat(selection: AssistantScope | null) {
  const state = useAssistantChat();
  const selectionKey = selection?.key ?? null;
  const pin = shownChat(state, selectionKey);

  // The pick, or the scope's newest: an issue's or an epic's own chats, a
  // project's or a rule's general ones.
  const pending = keyScope(pin.key);
  const ruleId = pending?.kind === 'rule' ? pending.id : undefined;
  const projectKey = pending?.kind === 'project' ? pending.key : undefined;
  const scopeChats =
    useConversations(
      // An issue's newest is its own query; `-` matches no issue.
      ruleId ? { ruleId } : projectKey ? { projectKey } : { issueKey: '-' },
    ).data ?? [];
  const issueKey = pin.key && !pending ? pin.key : undefined;
  const latestOfIssue = useIssueConversation(issueKey ?? '');
  const latestOfScope = useConversation(
    pending ? (scopeChats[0]?.conversation.id ?? '') : '',
  );
  const latest = pending ? latestOfScope : latestOfIssue;
  const picked = useConversation(pin.conversationId ?? '');
  const pickGone =
    !!pin.conversationId && picked.status === 'ready' && !picked.data;
  const active = activeTab(state, selectionKey);
  useEffect(() => {
    if (pickGone && active !== null) {
      updateAssistantChat((now) => ({
        ...now,
        tabs: now.tabs.map((tab, at) =>
          at === active ? { key: tab.key } : tab,
        ),
      }));
    }
  }, [pickGone, active]);
  const fresh = pin.conversationId === null;
  const shown = pin.conversationId && !pickGone ? picked : latest;
  const detail: ConversationDetail | null = fresh ? null : (shown.data ?? null);
  const conversation = detail?.conversation;
  const loading = !fresh && shown.status === 'loading';

  // What it's about: its stored scope once loaded, else the pin's.
  const key = conversation ? chatScopeKey(conversation) : pin.key;
  const { trail, issue, isEpic, rule, keyRule } = useChatTrail(
    key,
    (selection?.kind === 'epic' && selection.key === key) ||
      conversation?.scope?.kind === 'epic',
  );
  const level = trail.find((l) => l.current);
  const scope: AssistantScope | null =
    selection && selection.key === key
      ? selection
      : key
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
  const place = {
    ...chatPlace({
      detail,
      key,
      conversationId: pin.conversationId ?? undefined,
      fresh,
      subject,
    }),
    ...(isEpic ? { epic: true } : {}),
  };

  // The chat shown, with its newest resolved: what ⇧⌘P pins.
  const current: ChatPin = {
    key,
    conversationId: conversation?.id ?? (fresh ? null : undefined),
  };
  // Asked in: a pinned tab holds what it made; the selection's follows on.
  // Its box stays focused as the chat's place changes under it.
  const keepShown = (id: string) => {
    updateAssistantChat((now) => chatStarted(now, selectionKey, key, id));
    requestChatFocus();
  };

  // What the page's chat compares itself with (Move to sidebar, leaving it).
  const shownId = conversation?.id ?? null;
  useEffect(() => {
    if (state.open) noteChatShown(shownId);
  }, [shownId, state.open]);
  return {
    state,
    selection,
    key,
    scope,
    issueKey: issueKey ?? (key && !keyScope(key) ? key : undefined),
    rule,
    conversation,
    detail,
    fresh,
    loading,
    subject,
    place,
    trail,
    current,
    /** The strip: pinned tabs, then the selection's. */
    tabs: chatTabs(state, selectionKey),
    /** The tab shown is a pinned one. */
    pinned: active !== null,
    issueType: issue?.type,
    keepShown,
  };
}

export type WindowChat = ReturnType<typeof useWindowChat>;
