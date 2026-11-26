// Where a chat sits and what follows from it: what the ask box is about,
// what it says, and which turn is its own. Pure, no window needed.

import type { AgentSubject } from './agents';
import { activeTurnOf, type AssistantTurn } from './assistant';
import { keyIssues, keyScope } from './assistant-chat';
import type {
  ConversationDetail,
  ConversationMessage,
  ConversationScope,
} from './conversations';

/**
 * Where a conversation is: a chat (its row once loaded, `conversationId`
 * naming it before), or a new one made by its first question or skill
 * (`startNewChat`). A chat has no issue of its own: what it is about is
 * what it tags (`#PAY-12`). `fresh` marks a new chat (+) that is no other
 * chat's.
 */
export interface ConversationPlace {
  detail: ConversationDetail | null;
  /**
   * A chat about this, not made yet, made by its first question or starter
   * (a rule's, beside it on the Rules page; a project's); none: a new chat.
   */
  scope?: ConversationScope;
  conversationId?: string;
  fresh?: boolean;
  /** What the start state and the box name instead (`“Summary”`). */
  subject?: string;
  /**
   * A new chat's context (the floating chat's: what ✦ pinned or the page
   * shows): what its first question or skill starts it about, besides
   * what it tags. The box's words stay the new chat's whatever it is.
   */
  context?: ChatContext;
}

/** What a new chat starts about: an issue's or an epic's key, or a scope. */
export interface ChatContext {
  tags?: string[];
  scope?: ConversationScope;
}

/** A key as a new chat's context: a project's, a rule's or a release's scope, else its tags (one issue, or several rows). */
export function contextOfKey(key: string | null): ChatContext | undefined {
  if (!key) return undefined;
  const scope = keyScope(key);
  return scope ? { scope } : { tags: keyIssues(key) };
}

/**
 * What a chat not made yet starts with: its scope (a rule's beside it, or
 * its context's) and its context's tags; none once it exists.
 */
export function startingContext(place: ConversationPlace): ChatContext {
  if (place.detail) return {};
  const scope = place.scope ?? place.context?.scope;
  const tags = place.context?.tags;
  return { ...(scope ? { scope } : {}), ...(tags?.length ? { tags } : {}) };
}

/**
 * The conversation's turn in progress: its own, by id once known; none for
 * a new chat, so another chat's turn never shows in it.
 */
export function conversationTurn(
  turns: Record<string, AssistantTurn> | undefined,
  place: ConversationPlace,
): AssistantTurn | null {
  if (place.detail) return activeTurnOf(turns, place.detail.conversation.id);
  if (place.conversationId) return activeTurnOf(turns, place.conversationId);
  return null;
}

/** A chat this place is about, not made yet (a rule's, beside it). */
export const pendingScope = (place: ConversationPlace) =>
  place.detail ? undefined : place.scope;

/** A chat not started yet, about nothing but what it will tag. */
export const isNewChat = (place: ConversationPlace) =>
  !place.detail && !pendingScope(place);

/** Who owns the box's unsent words: the chat, or the scope it will have. */
export function composerOwner(place: ConversationPlace) {
  const scope = pendingScope(place);
  return (
    place.detail?.conversation.id ??
    (scope ? `scope:${JSON.stringify(scope)}` : '')
  );
}

/** What an outside app is told the chat is about: its tags and scope. */
export function placeSubject(place: ConversationPlace): AgentSubject {
  const conversation = place.detail?.conversation;
  const tags = conversation?.tags ?? [];
  const scope = conversation?.scope ?? pendingScope(place);
  return {
    ...(tags.length > 0 ? { tags } : {}),
    ...(scope ? { scope } : {}),
  };
}

/** The start state's title. */
export function startTitle(place: ConversationPlace) {
  return place.subject
    ? `Ask about ${place.subject}`
    : 'Ask about your Jira work';
}

/** What the Assistant reads here, and that nothing is written unasked. */
export function startDetail(place: ConversationPlace) {
  const scope =
    place.detail?.conversation.scope ?? startingContext(place).scope;
  if (scope?.kind === 'project') {
    return 'The Assistant reads this project’s epics and issues. Nothing reaches Jira until you post or save it.';
  }
  if (scope?.kind === 'rule') {
    return 'The Assistant reads this rule and its recent runs. A change comes as a card; nothing is saved until you accept it.';
  }
  return 'The Assistant reads the issues you tag with #, and their code. Nothing reaches Jira until you post or save it.';
}

/** What the box says while empty. */
export function askPlaceholder(place: ConversationPlace) {
  if (place.subject) return `Ask about ${place.subject}…`;
  return isNewChat(place)
    ? 'Ask about your Jira work, # to tag an issue…'
    : 'Ask a follow-up…';
}

/** A question to change: the one named, else the newest asked in words. */
export function questionToEdit(
  messages: readonly ConversationMessage[],
  messageId?: string,
) {
  return messageId
    ? messages.find((m) => m.id === messageId && m.role === 'user')
    : messages.findLast((m) => m.role === 'user' && !m.skillId);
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
  (message.role === 'system' &&
    (!!message.handoff || !!message.repoQuestion || !!message.targetQuestion));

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

// ── The window's chat ───────────────────────────────────────────────────

/**
 * Where the window's chat is, loaded or not: its chat once loaded; before
 * that, a project's or rule's chat made by its first question
 * (`keyScope`); else a new chat (an issue's key is a tag its box is
 * prefilled with, not a place).
 */
export function chatPlace({
  detail,
  key,
  conversationId,
  fresh,
  subject,
}: {
  detail: ConversationDetail | null;
  /** The chat's scope key (`PAY-12`, `project:PAY`, `rule:id`); null: general. */
  key: string | null;
  /** Picked but not loaded yet: that chat's turn. */
  conversationId: string | undefined;
  fresh: boolean;
  subject: string | undefined;
}): ConversationPlace {
  if (detail) return { detail, subject };
  const scope = keyScope(key);
  return {
    detail: null,
    ...(scope ? { scope } : {}),
    conversationId,
    fresh: fresh || (!scope && !conversationId),
    subject,
  };
}

/**
 * Who comes next when `list[at]` goes: the one after it, else the one
 * before; none when it was the last.
 */
export function neighbourOf<T>(list: readonly T[], at: number): T | undefined {
  const next = list[at + 1] ?? list[at - 1];
  return next === list[at] ? undefined : next;
}
