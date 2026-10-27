import { createLocalStore, useLocalStore } from './localStore';

/**
 * What a side panel's Assistant is about: what the page has selected. An
 * issue (its page, My work's row, an epic's selected issue), an epic (its
 * page with nothing selected), an Inbox item (its issue) or a rule (the
 * Rules page's open rule; `key` is `ruleScope`'s, never an issue key).
 * Switching the selection switches the chat.
 */
export type AssistantScope =
  | { kind: 'issue'; key: string }
  | { kind: 'epic'; key: string }
  | { kind: 'inboxItem'; key: string; itemId: string }
  | { kind: 'rule'; key: string; ruleId: string };

/** The Rules page's open rule as a side panel scope. */
export const ruleScope = (ruleId: string): AssistantScope => ({
  kind: 'rule',
  key: `rule:${ruleId}`,
  ruleId,
});

/** The issue a scope is about; none for a rule. */
export const scopeIssueOf = (scope: AssistantScope | null) =>
  scope && scope.kind !== 'rule' ? scope.key : undefined;

/** The side panel's two sides: Details (Issue on lists) and the Assistant. */
export type PanelSide = 'details' | 'assistant';

/**
 * One window's side panel state (docs/ui-structure.md › Switched side
 * panels): which side shows, kept across pages (each launch starts on
 * Details), and the chat a
 * user picked (History, Move to sidebar, New chat) instead of the scope's
 * newest. A pick belongs to its issue, so every view that selects the issue
 * (its page, My work, an epic) shows the same chat; a general chat moved
 * beside the selection lasts until the selection changes.
 */
export interface AssistantSideState {
  side: PanelSide;
  /** The chat picked per issue key; null: a new chat not asked yet. */
  chats: Record<string, string | null>;
  /** A general chat moved beside the selection. */
  general: string | null;
}

/** A scope's key: its issue's, or a rule's; what `chats` is keyed by. */
export const scopeKeyOf = (scope: AssistantScope) => scope.key;

const state = createLocalStore<AssistantSideState>({
  side: 'details',
  chats: {},
  general: null,
});

function set(next: Partial<AssistantSideState>) {
  state.set({ ...state.get(), ...next });
}

/** The side panel's state in this window. */
export function useAssistantSide() {
  return useLocalStore(state);
}

export function readAssistantSide() {
  return state.get();
}

/** Shows a side (`assistant.toggleSidebar`, the switch). */
export function showSide(side: PanelSide) {
  set({ side });
}

/**
 * Shows the Assistant with `conversationId` in the side panel (History's
 * pick, Move to sidebar); `scopeKey` is its issue (or rule, `ruleScope`),
 * null for a general chat.
 */
export function showInSidebar(conversationId: string, scopeKey: string | null) {
  if (scopeKey === null) {
    set({ side: 'assistant', general: conversationId });
    return;
  }
  set({
    side: 'assistant',
    chats: { ...state.get().chats, [scopeKey]: conversationId },
    general: null,
  });
}

/**
 * A new chat for `scopeKey` (`assistant.newSidebarChat`): an empty one
 * until its first question or quick action starts it.
 */
export function showNewChat(scopeKey: string) {
  set({
    side: 'assistant',
    chats: { ...state.get().chats, [scopeKey]: null },
    general: null,
  });
}

/**
 * Drops a general chat moved beside the selection (a new selection) and,
 * given an issue key, that issue's pick: back to its newest chat.
 */
export function clearChosenChat(scopeKey?: string) {
  if (scopeKey === undefined) {
    set({ general: null });
    return;
  }
  const { [scopeKey]: _dropped, ...chats } = state.get().chats;
  set({ chats, general: null });
}
