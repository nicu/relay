import { useEffect, useRef } from 'react';
import type {
  Conversation,
  ConversationDetail,
  ConversationScope,
} from '../../shared/conversations';
import {
  useConversation,
  useConversations,
  useIssueConversation,
} from '../data/useConversations';
import { useRules } from '../data/useRules';
import { chatPick, sidebarPlace } from '../../shared/conversation-place';
import {
  clearChosenChat,
  scopeIssueOf,
  showInSidebar,
  useAssistantSide,
  type AssistantScope,
} from './useAssistantSide';

/**
 * The chat the side panel's Assistant shows for its scope: a general one
 * moved beside the selection, else the one picked for this issue, else the
 * issue's newest. A rule's chats are general ones scoped to it. A pick that
 * was deleted falls back to the newest.
 */
export function useSidebarChat(scope: AssistantScope) {
  const key = scope.key;
  const issueKey = scopeIssueOf(scope);
  const ruleId = scope.kind === 'rule' ? scope.ruleId : undefined;
  const rule = useRules().data?.rules.find(
    (entry) => entry.rule.id === ruleId,
  )?.rule;
  const ruleChat: ConversationScope | undefined = ruleId
    ? { kind: 'rule', id: ruleId }
    : undefined;
  const chats =
    useConversations(ruleId ? { ruleId } : { issueKey: key }).data ?? [];

  const side = useAssistantSide();
  const pick = chatPick(side, key);
  const fresh = !!pick && pick.conversationId === null;
  const latestOfIssue = useIssueConversation(issueKey ?? '');
  const latestOfRule = useConversation(
    ruleId ? (chats[0]?.conversation.id ?? '') : '',
  );
  const latest = ruleId ? latestOfRule : latestOfIssue;
  const picked = useConversation(pick?.conversationId ?? '');
  const pickGone =
    !!pick?.conversationId && picked.status === 'ready' && !picked.data;
  const shownChat = pick?.conversationId && !pickGone ? picked : latest;
  const detail: ConversationDetail | null = fresh
    ? null
    : (shownChat.data ?? null);
  const conversation = detail?.conversation;

  // An issue's pick stays with the issue; a general chat goes with the
  // selection it was moved beside.
  const shownKey = useRef(key);
  const general = side.general !== null;
  useEffect(() => {
    const previous = shownKey.current;
    shownKey.current = key;
    if (previous !== key && general) clearChosenChat();
  }, [key, general]);
  useEffect(() => {
    if (pickGone) clearChosenChat(key);
  }, [pickGone, key]);

  // A rule's chat names the rule; one moved here about something else
  // doesn't.
  const ofRule = (c: Conversation | undefined) =>
    !c || (c.scope?.kind === 'rule' && c.scope.id === ruleId);
  const subject = rule && ofRule(conversation) ? `“${rule.name}”` : undefined;
  const place = sidebarPlace({
    detail,
    key,
    ruleChat,
    conversationId: pick?.conversationId ?? undefined,
    fresh,
    subject,
  });
  // A chat started here (a new one, the issue's or the rule's first) stays
  // shown.
  const keepShown = (id: string) => {
    if (fresh || (ruleChat && !detail)) showInSidebar(id, key);
  };

  return {
    key,
    issueKey,
    rule,
    ruleChat,
    chats,
    conversation,
    fresh,
    subject,
    place,
    keepShown,
  };
}

export type SidebarChat = ReturnType<typeof useSidebarChat>;
