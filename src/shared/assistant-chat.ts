// The window's Assistant chat (docs/assistant.md › Where it shows): one
// chat that sits docked under the side panel's details, floats over the
// page, or minimises to a pill, and never closes when the page changes.
// It shows one conversation, which stays put as the page changes: a chat
// is about what is `#`tagged in it, and only Chats, New chat and ✦
// (`assistant.chatAbout`) change it. Decided here, pure, so every place
// draws the same chat the same way.

import type { IssueRef } from './data/models';
import type {
  Conversation,
  ConversationScope,
  NewChatAbout,
} from './conversations';
import { issueKeyProject } from './issue-key';

/** Where the chat is drawn while open (the Assistant page is its third place). */
export type ChatPlace = 'dock' | 'float';

/** One window's chat. */
export interface AssistantChatState {
  /** Shown (docked or floating); closed only by Esc or ×. */
  open: boolean;
  /** Where it shows while open, the last place used. */
  place: ChatPlace;
  /** Floating, folded to the pill. */
  minimised: boolean;
  /** The conversation shown; null: a new chat, nothing asked yet. */
  conversationId: string | null;
  /**
   * A new chat's scope key (`project:PAY`, `rule:id`), what its first
   * question starts; null: none (My work, and what's tagged).
   */
  newScope: string | null;
  /** The issue key ✦ last put in a new chat's box, which the next replaces. */
  prefilled: string | null;
}

export const CHAT_START: AssistantChatState = {
  open: false,
  place: 'dock',
  minimised: false,
  conversationId: null,
  newScope: null,
  prefilled: null,
};

/** Shows a stored conversation (a Chats pick, the page's chat coming back). */
export const showConversation = (
  state: AssistantChatState,
  conversationId: string,
): AssistantChatState => ({ ...state, conversationId, newScope: null });

/**
 * New chat: nothing asked yet, about `newScope` (none: what's tagged). Its
 * box keeps what was written in it, ✦'s tag too.
 */
export const newChat = (
  state: AssistantChatState,
  newScope: string | null = null,
): AssistantChatState => ({ ...state, conversationId: null, newScope });

/**
 * Asked in: the conversation its first question made shows from now on;
 * the box it was asked from is empty again.
 */
export const chatStarted = (
  state: AssistantChatState,
  conversationId: string,
): AssistantChatState => ({
  ...showConversation(state, conversationId),
  prefilled: null,
});

/** What ✦ puts in the box: `#key`, in place of the tag `replace` it put before. */
export interface ChatPrefill {
  key: string;
  replace: string | null;
}

/**
 * ✦ (`assistant.chatAbout`) on `key`. An issue's or an epic's key: a new
 * chat (the one shown while nothing is asked in it, else a new one) with
 * `#KEY` in its box, replacing the tag ✦ put there before. A project's or a
 * rule's key, or none: a new chat with that scope, unless the chat shown is
 * one already.
 */
export function chatAbout(
  state: AssistantChatState,
  key: string | null,
): { state: AssistantChatState; prefill: ChatPrefill | null } {
  const isNew = state.conversationId === null;
  if (key !== null && !keyScope(key)) {
    return {
      state: { ...(isNew ? state : newChat(state)), prefilled: key },
      prefill: { key, replace: state.prefilled },
    };
  }
  if (isNew && state.newScope === key) return { state, prefill: null };
  return { state: newChat(state, key), prefill: null };
}

// ── Scope ────────────────────────────────────────────────────────────────

/** The scope key a stored chat is about; null: a general one. */
export function chatScopeKey(
  conversation: Pick<Conversation, 'issueKey' | 'scope'>,
): string | null {
  if (conversation.issueKey) return conversation.issueKey;
  const scope = conversation.scope;
  switch (scope?.kind) {
    case 'epic':
      return scope.key;
    case 'project':
      return `project:${scope.key}`;
    case 'rule':
      return `rule:${scope.id}`;
    case 'issues':
      return scope.keys.length === 1 ? scope.keys[0] : null;
    default:
      return null;
  }
}

/** The scope key of what a new chat on the Assistant page is about. */
export function newChatScopeKey(about: NewChatAbout): string | null {
  switch (about.kind) {
    case 'myWork':
      return null;
    case 'project':
      return `project:${about.key}`;
    default:
      return about.key;
  }
}

/** The general scope a key names: a project's or a rule's; none for an issue. */
export function keyScope(key: string | null): ConversationScope | undefined {
  if (key?.startsWith('project:'))
    return { kind: 'project', key: key.slice(8) };
  if (key?.startsWith('rule:')) return { kind: 'rule', id: key.slice(5) };
  return undefined;
}

/** Where the chat shows now; none while closed, unset up, or on its page. */
export type ChatShown = 'dock' | 'float' | 'pill' | null;

/**
 * Where the chat shows: floating (its pill while minimised), or docked
 * while the side panel shows, else waiting as its pill.
 */
export function chatShownAt(
  state: Pick<AssistantChatState, 'open' | 'place' | 'minimised'>,
  { hidden, inspectorOpen }: { hidden: boolean; inspectorOpen: boolean },
): ChatShown {
  if (hidden || !state.open) return null;
  if (state.place === 'float') return state.minimised ? 'pill' : 'float';
  return inspectorOpen ? 'dock' : 'pill';
}

/**
 * A level of a chat's scope (`Relay app › ⚡ APP-23 › ✓ APP-30`): what its
 * title, its Chats menu's About group and its starters name.
 */
export interface TrailLevel {
  /** Its scope key. */
  key: string | null;
  kind: 'project' | 'epic' | 'issue' | 'rule' | 'general';
  /** Its name: a project's or an epic's, an issue's key. */
  label: string;
  /** An epic's key, when its name is the label (the step's tooltip). */
  hint?: string;
  /** Its key, shown instead of a name in a narrow chat (`NW`, `NW-100`). */
  short?: string;
  /** The chat's own level. */
  current: boolean;
}

/**
 * The chat's scope and the levels above it: an issue's project and epic,
 * an epic's project. A rule's chat and a general one have one level.
 */
export function chatTrail({
  key,
  isEpic,
  summary,
  epic,
  projectName,
  ruleName,
}: {
  key: string | null;
  /** The key is an epic's. */
  isEpic?: boolean;
  /** The key's issue's summary: an epic's name. */
  summary?: string;
  /** An issue's epic, when Relay holds it. */
  epic?: IssueRef;
  /** The project's name, from the projects the user can browse. */
  projectName?: (projectKey: string) => string | undefined;
  ruleName?: string;
}): TrailLevel[] {
  if (key === null) {
    // As its box says it: `Ask about your Jira work…`.
    return [
      { key: null, kind: 'general', label: 'Your Jira work', current: true },
    ];
  }
  if (key.startsWith('rule:')) {
    return [{ key, kind: 'rule', label: ruleName ?? 'Rule', current: true }];
  }
  const projectKey = key.startsWith('project:')
    ? key.slice(8)
    : issueKeyProject(key);
  const project: TrailLevel = {
    key: `project:${projectKey}`,
    kind: 'project',
    label: projectName?.(projectKey) ?? projectKey,
    short: projectKey,
    current: key.startsWith('project:'),
  };
  if (project.current) return [project];
  const epicLevel = (
    epicKey: string,
    name: string | undefined,
    current: boolean,
  ): TrailLevel => ({
    key: epicKey,
    kind: 'epic',
    label: name || epicKey,
    ...(name ? { hint: epicKey } : {}),
    short: epicKey,
    current,
  });
  if (isEpic) return [project, epicLevel(key, summary, true)];
  return [
    project,
    ...(epic && epic.key !== key
      ? [epicLevel(epic.key, epic.summary, false)]
      : []),
    { key, kind: 'issue', label: key, current: true },
  ];
}
