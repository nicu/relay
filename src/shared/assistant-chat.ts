// The window's Assistant chat (docs/assistant.md › Where it shows): one
// chat that sits docked under the side panel's details, floats over the
// page, or minimises to a pill, and never closes when the page changes.
// What it shows, its tabs and their pins are decided here, pure, so
// every place draws the same chat the same way.

import type { IssueRef } from './data/models';
import type {
  Conversation,
  ConversationScope,
  NewChatAbout,
} from './conversations';
import { issueKeyProject } from './issue-key';

/** Where the chat is drawn while open (the Assistant page is its third place). */
export type ChatPlace = 'dock' | 'float';

/** A chat held whatever the page selects. */
export interface ChatPin {
  /** Its scope's key (`PAY-12`, `project:PAY`, `rule:id`); null: general. */
  key: string | null;
  /** Its chat; null: a new one, not asked yet; absent: the scope's newest. */
  conversationId?: string | null;
}

/** One window's chat. */
export interface AssistantChatState {
  /** Shown (docked or floating); closed only by Esc or ×. */
  open: boolean;
  /** Where it shows while open, the last place used. */
  place: ChatPlace;
  /** Floating, folded to the pill. */
  minimised: boolean;
  /** The pinned chats, each a tab, in the order pinned. */
  tabs: ChatPin[];
  /**
   * The tab shown: a pinned one (its index); null: the selection's tab,
   * which follows the page.
   */
  active: number | null;
  /** The selection's tab: a new chat about the selection, not its newest. */
  fresh: boolean;
  /**
   * The selection's tab with nothing selected: the general chat asked in
   * last, shown until another is started (none: a new one).
   */
  general: string | null;
}

export const CHAT_START: AssistantChatState = {
  open: false,
  place: 'dock',
  minimised: false,
  tabs: [],
  active: null,
  fresh: false,
  general: null,
};

/**
 * The pinned tab shown: the one picked, else, while the selection's tab
 * would show, a pinned tab about the selection (it stands in for it, so
 * the same chat never shows twice). None: the selection's tab shows.
 */
export function activeTab(
  state: AssistantChatState,
  selectionKey: string | null,
): number | null {
  if (state.active !== null && state.tabs[state.active]) return state.active;
  if (state.fresh) return null;
  const same = state.tabs.findIndex((tab) => tab.key === selectionKey);
  return same < 0 ? null : same;
}

/**
 * Whether the selection's own tab shows in the strip: not while a pinned
 * tab stands for the same scope.
 */
export function selectionTabShown(
  state: AssistantChatState,
  selectionKey: string | null,
) {
  return state.fresh || !state.tabs.some((tab) => tab.key === selectionKey);
}

/**
 * What the chat shows: the active pinned tab, else the selection's newest
 * (a new one after New chat); with nothing selected, the general chat
 * asked in last, or a new one.
 */
export function shownChat(
  state: AssistantChatState,
  selectionKey: string | null,
): ChatPin {
  const at = activeTab(state, selectionKey);
  if (at !== null) return state.tabs[at];
  if (state.fresh) return { key: selectionKey, conversationId: null };
  if (selectionKey === null) {
    return { key: null, conversationId: state.general };
  }
  return { key: selectionKey };
}

/** Shows a tab: a pinned one (its index), or null for the selection's. */
export const showTab = (
  state: AssistantChatState,
  index: number | null,
): AssistantChatState => ({
  ...state,
  active: index !== null && state.tabs[index] ? index : null,
});

/**
 * Pins `pin` as a tab and shows it (Pin, a Chats pick, the page's chat
 * coming back). A chat pinned already shows its own tab.
 */
export function pinChat(
  state: AssistantChatState,
  pin: ChatPin,
): AssistantChatState {
  const same = state.tabs.findIndex(
    (tab) =>
      tab.key === pin.key &&
      (tab.conversationId ?? null) === (pin.conversationId ?? null),
  );
  if (same >= 0) return { ...state, active: same };
  return {
    ...state,
    tabs: [...state.tabs, pin],
    active: state.tabs.length,
    fresh: false,
  };
}

/** Unpins a tab: it goes, and the selection's tab shows if it was shown. */
export function unpinTab(
  state: AssistantChatState,
  index: number,
): AssistantChatState {
  if (!state.tabs[index]) return state;
  const active =
    state.active === null || state.active === index
      ? null
      : state.active > index
        ? state.active - 1
        : state.active;
  return {
    ...state,
    tabs: state.tabs.filter((_, at) => at !== index),
    active,
  };
}

/** A tab of the chat's strip: a pinned chat, or the selection's. */
export interface ChatTab {
  pin: ChatPin;
  /** A pinned tab's index; null: the selection's tab. */
  index: number | null;
  active: boolean;
}

/** The strip: the pinned tabs in order, then the selection's (when shown). */
export function chatTabs(
  state: AssistantChatState,
  selectionKey: string | null,
): ChatTab[] {
  const at = activeTab(state, selectionKey);
  const pinned = state.tabs.map((pin, index) => ({
    pin,
    index,
    active: index === at,
  }));
  if (!selectionTabShown(state, selectionKey)) return pinned;
  return [
    ...pinned,
    {
      pin: shownChat({ ...state, active: null }, selectionKey),
      index: null,
      active: at === null,
    },
  ];
}

/**
 * Asked in: the chat it made shows from now on. A pinned tab holds it;
 * the selection's tab stays following (only Pin pins), its scope's newest
 * now being this chat, or, with nothing selected, as the general chat.
 */
export function chatStarted(
  state: AssistantChatState,
  selectionKey: string | null,
  key: string | null,
  conversationId: string,
): AssistantChatState {
  const at = activeTab(state, selectionKey);
  if (at !== null) {
    return {
      ...state,
      tabs: state.tabs.map((tab, i) =>
        i === at ? { key, conversationId } : tab,
      ),
    };
  }
  return {
    ...state,
    fresh: false,
    ...(key === null ? { general: conversationId } : {}),
  };
}

/**
 * ⇧⌘P: the selection's tab pins the chat shown (`shown`, its newest
 * resolved to an id); a pinned tab unpins.
 */
export function togglePin(
  state: AssistantChatState,
  selectionKey: string | null,
  shown: ChatPin,
): AssistantChatState {
  const at = activeTab(state, selectionKey);
  return at === null ? pinChat(state, shown) : unpinTab(state, at);
}

/**
 * New chat: about the tab's own scope. A pinned tab starts over on its
 * scope (empty until asked); the selection's is a new chat about it.
 */
export function newChat(
  state: AssistantChatState,
  selectionKey: string | null,
): AssistantChatState {
  const at = activeTab(state, selectionKey);
  if (at !== null) {
    return {
      ...state,
      active: at,
      tabs: state.tabs.map((tab, i) =>
        i === at ? { key: tab.key, conversationId: null } : tab,
      ),
    };
  }
  return { ...state, fresh: true };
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
 * Chats menu groups by, and what its tab and starters name.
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
