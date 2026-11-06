// The window's Assistant chat (docs/assistant.md › Where it shows): one
// panel floating over the page, above the status bar, or the Assistant
// page. The status bar holds its chats as tabs; a tab shows its chat in
// the panel, and the panel folds back into its tab. A new chat (nothing
// asked yet) is about its context: what ✦ pinned, else what the page
// shows, until its first question tags it. Decided here, pure, so every
// place draws the same chat the same way.

import type { IssueRef } from './data/models';
import type {
  Conversation,
  ConversationScope,
  NewChatAbout,
} from './conversations';
import { issueKeyProject } from './issue-key';

/** One window's chat. */
export interface AssistantChatState {
  /** The floating panel shows; else only the status bar's tabs do. */
  open: boolean;
  /** The conversation shown; null: a new chat, nothing asked yet. */
  conversationId: string | null;
  /**
   * What a new chat is about, pinned (✦, Open chat): an issue's or an
   * epic's key, `project:PAY`, `rule:id`; null: what the page shows.
   */
  newScope: string | null;
  /**
   * The context × took off the new chat: none shows while the page still
   * shows it; another selection, or ✦, brings one back.
   */
  dismissed: string | null;
  /** The chats in the status bar, oldest first. */
  tabs: string[];
}

export const CHAT_START: AssistantChatState = {
  open: false,
  conversationId: null,
  newScope: null,
  dismissed: null,
  tabs: [],
};

/** At most this many tabs; the oldest goes first. */
export const MAX_CHAT_TABS = 12;

const withTab = (tabs: readonly string[], id: string): string[] =>
  tabs.includes(id) ? [...tabs] : [...tabs, id].slice(-MAX_CHAT_TABS);

/**
 * Shows a stored conversation (a tab, a Chats pick, the page's chat coming
 * back), its tab added.
 */
export const showConversation = (
  state: AssistantChatState,
  conversationId: string,
): AssistantChatState => ({
  ...state,
  conversationId,
  newScope: null,
  tabs: withTab(state.tabs, conversationId),
});

/** New chat: nothing asked yet, about `newScope` (none: the page's). */
export const newChat = (
  state: AssistantChatState,
  newScope: string | null = null,
): AssistantChatState => ({
  ...state,
  conversationId: null,
  newScope,
  dismissed: null,
});

/** Asked in: the conversation its first question made shows, as a tab. */
export const chatStarted = showConversation;

/**
 * ✦ (`assistant.chatAbout`) on `key`: a new chat about it, its words kept
 * in its box; the chat shown before stays in its tab.
 */
export const chatAbout = (
  state: AssistantChatState,
  key: string | null,
): AssistantChatState => ({ ...newChat(state, key), open: true });

/**
 * A tab pressed: its chat in the panel; pressed while it shows, the panel
 * folds back into it.
 */
export function pressTab(
  state: AssistantChatState,
  conversationId: string,
): AssistantChatState {
  if (state.open && state.conversationId === conversationId) {
    return { ...state, open: false };
  }
  return { ...showConversation(state, conversationId), open: true };
}

/**
 * ✦ in the status bar: the new chat in the panel; pressed while it shows,
 * the panel folds away.
 */
export function pressNew(state: AssistantChatState): AssistantChatState {
  if (state.open && state.conversationId === null) {
    return { ...state, open: false };
  }
  return { ...newChat(state), open: true };
}

/**
 * A tab closed: it leaves the status bar (the chat stays in Chats). Shown
 * in the panel, the panel closes and the next ✦ is a new chat.
 */
export function closeTab(
  state: AssistantChatState,
  conversationId: string,
): AssistantChatState {
  const tabs = state.tabs.filter((id) => id !== conversationId);
  if (state.conversationId !== conversationId) return { ...state, tabs };
  return { ...newChat(state), tabs, open: false };
}

/**
 * What a new chat is about: what ✦ pinned, else what the page shows
 * (`pageKey`: an issue's or an epic's key, `project:PAY`, `rule:id`).
 */
export function chatContext(
  state: Pick<AssistantChatState, 'conversationId' | 'newScope' | 'dismissed'>,
  pageKey: string | null,
): string | null {
  if (state.conversationId !== null) return null;
  const key = state.newScope ?? pageKey;
  return key === state.dismissed ? null : key;
}

/**
 * × on a new chat's context (pinned or the page's): it asks about nothing
 * in particular, until the page shows something else than `pageKey` or ✦
 * pins a key.
 */
export const dropContext = (
  state: AssistantChatState,
  pageKey: string | null,
): AssistantChatState => ({ ...state, newScope: null, dismissed: pageKey });

// ── Scope ────────────────────────────────────────────────────────────────

/** The scope key a stored chat is about; null: a general one. */
export function chatScopeKey(
  conversation: Pick<Conversation, 'scope'>,
): string | null {
  const scope = conversation.scope;
  switch (scope?.kind) {
    case 'project':
      return `project:${scope.key}`;
    case 'rule':
      return `rule:${scope.id}`;
    default:
      return null;
  }
}

/** The scope key of what a new chat on the Assistant page is about. */
export function newChatScopeKey(about: NewChatAbout): string | null {
  return about.kind === 'project' ? `project:${about.key}` : null;
}

/** The general scope a key names: a project's or a rule's; none for an issue. */
export function keyScope(key: string | null): ConversationScope | undefined {
  if (key?.startsWith('project:'))
    return { kind: 'project', key: key.slice(8) };
  if (key?.startsWith('rule:')) return { kind: 'rule', id: key.slice(5) };
  return undefined;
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
