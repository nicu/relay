// Where a chat sits and what follows from it: what the ask box is about,
// what it says, and which turn is its own. Pure, no window needed.

import type { AgentSubject } from './agents';
import { activeTurnOf, type AssistantTurn } from './assistant';
import type {
  ConversationDetail,
  ConversationMessage,
  ConversationScope,
} from './conversations';
import { keyInText } from './new-issue';

/**
 * Where a conversation is: an issue's (made on first use), a general one,
 * or a new chat (made by its first question or recipe, `startNewChat`).
 * Before its row loads, `conversationId` names it when known, and `fresh`
 * marks a new chat (+) that is no other chat's.
 */
export type ConversationPlace = (
  | { issueKey: string; detail: ConversationDetail | null }
  | {
      issueKey?: undefined;
      detail: ConversationDetail | null;
      /**
       * A general chat about this, made by its first question or starter
       * (a rule's, beside it on the Rules page); none: a new chat, about
       * what `#` picks.
       */
      scope?: ConversationScope;
    }
) & {
  conversationId?: string;
  fresh?: boolean;
  /** What the start state and the box name instead (`“Summary”`). */
  subject?: string;
};

/**
 * The conversation's turn in progress: its own, by id once known; an
 * issue's first chat's before its row has loaded (any on the issue); none
 * for a new chat, so another chat's turn never shows in it.
 */
export function conversationTurn(
  turns: Record<string, AssistantTurn> | undefined,
  place: ConversationPlace,
): AssistantTurn | null {
  if (place.detail) return activeTurnOf(turns, place.detail.conversation.id);
  if (place.conversationId) return activeTurnOf(turns, place.conversationId);
  if (!place.issueKey || place.fresh) return null;
  return (
    Object.values(turns ?? {}).find(
      (turn) =>
        turn.issueKey === place.issueKey &&
        (turn.state === 'queued' || turn.state === 'running'),
    ) ?? null
  );
}

/** A general chat this place is about, not made yet (a rule's, beside it). */
export const pendingScope = (place: ConversationPlace) =>
  !place.detail && !place.issueKey && 'scope' in place
    ? place.scope
    : undefined;

/** A chat not started yet, about nothing but what `#` picks. */
export const isNewChat = (place: ConversationPlace) =>
  !place.detail && !place.issueKey && !pendingScope(place);

/** Who owns the box's unsent words: an issue's stay as its chat starts. */
export function composerOwner(place: ConversationPlace) {
  const scope = pendingScope(place);
  return (
    place.issueKey ??
    place.detail?.conversation.id ??
    (scope ? `scope:${JSON.stringify(scope)}` : '')
  );
}

/** What an outside app is told the chat is about; empty for a new chat. */
export function placeSubject(place: ConversationPlace): AgentSubject {
  const conversation = place.detail?.conversation;
  const issueKey = conversation?.issueKey ?? place.issueKey;
  if (issueKey) return { issueKey };
  const scope = conversation?.scope ?? pendingScope(place);
  return scope ? { scope } : {};
}

/** The start state's title. */
export function startTitle(place: ConversationPlace) {
  if (place.subject) return `Ask about ${place.subject}`;
  return place.issueKey
    ? `Ask about ${keyInText(place.issueKey)}`
    : 'Ask about your Jira work';
}

/** What the Assistant reads here, and that nothing is written unasked. */
export function startDetail(place: ConversationPlace, hasRepos: boolean) {
  if (place.issueKey) {
    return `The Assistant reads this issue${hasRepos ? ' and its code' : ''}, then drafts for you to review. Nothing reaches Jira until you post or save it.`;
  }
  const scope = place.detail?.conversation.scope ?? pendingScope(place);
  return scope?.kind === 'rule'
    ? 'The Assistant reads this rule and its recent runs. A change comes as a card; nothing is saved until you accept it.'
    : undefined;
}

/** What the box says while empty; `picked`: a new chat's `#` key. */
export function askPlaceholder(place: ConversationPlace, picked?: string) {
  const subject =
    place.subject ??
    (place.issueKey
      ? keyInText(place.issueKey)
      : isNewChat(place) && picked
        ? keyInText(picked)
        : null);
  if (subject) return `Ask about ${subject}…`;
  return isNewChat(place) ? 'Ask about your Jira work…' : 'Ask a follow-up…';
}

/** A question to change: the one named, else the newest asked in words. */
export function questionToEdit(
  messages: readonly ConversationMessage[],
  messageId?: string,
) {
  return messageId
    ? messages.find((m) => m.id === messageId && m.role === 'user')
    : messages.findLast((m) => m.role === 'user' && !m.recipeId);
}

/** An answer with nothing waiting on it: it can go to the issue as it is. */
export const isPlainAnswer = (message: ConversationMessage) =>
  message.role === 'assistant' && !message.draft;

/** The newest plain answer that didn't fail. */
export const newestPlainAnswer = (messages: readonly ConversationMessage[]) =>
  messages.findLast((m) => isPlainAnswer(m) && !m.error);

/** An answer as the comment it would post; none if it can't go. */
export function answerComment(
  message: ConversationMessage | null | undefined,
  issueKey: string | undefined,
) {
  if (!message || !issueKey || !isPlainAnswer(message)) return null;
  return { key: issueKey, body: message.text };
}

/** A message the chat draws as a row: not a tool's, nor a bare system note. */
export const shownInChat = (message: ConversationMessage) =>
  message.role === 'user' ||
  message.role === 'assistant' ||
  (message.role === 'system' && (!!message.handoff || !!message.repoQuestion));

/** Something asked, or a turn on its way: the chat shows its thread. */
export function conversationStarted(
  turns: Record<string, AssistantTurn> | undefined,
  place: ConversationPlace,
): boolean {
  return (
    !!conversationTurn(turns, place) ||
    (place.detail?.messages ?? []).some(shownInChat)
  );
}

// ── The side panel's Assistant ──────────────────────────────────────────

/** The chat asked for: a general one moved here, else this scope's pick. */
export function chatPick(
  side: {
    /** The chat picked per issue key; null: a new chat not asked yet. */
    chats: Record<string, string | null>;
    /** A general chat moved beside the selection. */
    general: string | null;
  },
  key: string,
) {
  if (side.general !== null) return { conversationId: side.general };
  return key in side.chats ? { conversationId: side.chats[key] } : null;
}

/** Where the side panel's chat is, loaded or not. */
export function sidebarPlace({
  detail,
  key,
  ruleChat,
  conversationId,
  fresh,
  subject,
}: {
  detail: ConversationDetail | null;
  /** The scope's key: its issue, while no chat is loaded. */
  key: string;
  ruleChat: ConversationScope | undefined;
  /** Picked but not loaded yet: that chat's turn, not the issue's. */
  conversationId: string | undefined;
  fresh: boolean;
  subject: string | undefined;
}): ConversationPlace {
  const issueKey = detail?.conversation.issueKey;
  if (issueKey) return { issueKey, detail };
  if (detail) return { issueKey: undefined, detail, subject };
  if (ruleChat) {
    return {
      issueKey: undefined,
      detail: null,
      scope: ruleChat,
      conversationId,
      fresh,
      subject,
    };
  }
  return { issueKey: key, detail: null, conversationId, fresh };
}

/**
 * Who comes next when `list[at]` goes: the one after it, else the one
 * before; none when it was the last.
 */
export function neighbourOf<T>(list: readonly T[], at: number): T | undefined {
  const next = list[at + 1] ?? list[at - 1];
  return next === list[at] ? undefined : next;
}
