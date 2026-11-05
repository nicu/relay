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
import { adfMarkdown } from './adf';
import { issueKeyProject } from './issue-key';
import { editorToAdf, type RichNode } from './rich-text';

/** Where the chat is drawn while open (the Assistant page is its third place). */
export type ChatPlace = 'dock' | 'float' | 'tab';

/** One window's chat. */
export interface AssistantChatState {
  /** Shown (docked or floating); closed only by Esc or ×. */
  open: boolean;
  /**
   * As the side panel's tab: open, its tab kept in the panel's switch, but
   * the panel's own pane in front (another pane picked, Esc). × closes it.
   */
  behind: boolean;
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
  behind: false,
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

/**
 * What ✦ puts in the box: `#key`, in place of the tag `replace` it put
 * before; `key` null: the box emptied (its words kept in Chats).
 */
export interface ChatPrefill {
  key: string | null;
  replace: string | null;
}

/**
 * ✦ (`assistant.chatAbout`) on `key`: always a chat of its own, never more
 * words in the one shown. The chat shown is reused only while nothing is
 * in it: no question asked, nothing written in its box but the tag ✦ put
 * there (`kept` false); else a new chat starts (the one shown stays in
 * Chats: asked, or kept with its words by the caller). An issue's or an
 * epic's key: `#KEY` in the box, in place of ✦'s last tag. A project's or
 * a rule's key, or none: a chat with that scope.
 */
export function chatAbout(
  state: AssistantChatState,
  key: string | null,
  kept = false,
): { state: AssistantChatState; prefill: ChatPrefill | null } {
  const empty = state.conversationId === null && !kept;
  if (key !== null && !keyScope(key)) {
    return {
      state: { ...(empty ? state : newChat(state)), prefilled: key },
      // A tag ✦ left in the new chat's box goes; kept words took theirs.
      prefill: { key, replace: kept ? null : state.prefilled },
    };
  }
  if (empty && state.newScope === key) return { state, prefill: null };
  return {
    state: { ...newChat(state, key), prefilled: null },
    // Its words went to Chats: an empty box for the new chat.
    prefill: kept ? { key: null, replace: null } : null,
  };
}

/**
 * The words written in a new chat's box, as Markdown, less the tag ✦ put
 * there (`autoTag`); empty: nothing of the user's.
 */
export function draftWords(doc: RichNode, autoTag: string | null): string {
  const words = adfMarkdown(editorToAdf(doc)).trim();
  if (!autoTag) return words;
  const tag = `#${autoTag}`;
  const at = words.indexOf(tag);
  return at < 0
    ? words
    : (words.slice(0, at) + words.slice(at + tag.length)).trim();
}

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

/** Where the chat shows now; none while closed, unset up, or on its page. */
export type ChatShown = 'dock' | 'float' | 'tab' | 'pill' | null;

/**
 * Where the chat shows: floating (its pill while minimised), or docked
 * while the side panel shows, else waiting as its pill.
 */
export function chatShownAt(
  state: Pick<AssistantChatState, 'open' | 'place' | 'minimised'> &
    Partial<Pick<AssistantChatState, 'behind'>>,
  { hidden, inspectorOpen }: { hidden: boolean; inspectorOpen: boolean },
): ChatShown {
  if (hidden || !state.open) return null;
  if (state.place === 'tab' && state.behind) return null;
  if (state.place === 'float') return state.minimised ? 'pill' : 'float';
  if (!inspectorOpen) return 'pill';
  return state.place;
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
