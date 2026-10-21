import { createLocalStore, useLocalStore } from './localStore';

/**
 * What a side panel's Assistant is about: what the page has selected. An
 * issue (its page, My work's row, an epic's selected issue), an epic (its
 * page with nothing selected) or an Inbox item (its issue). Switching the
 * selection switches the chat.
 */
export type AssistantScope =
  | { kind: 'issue'; key: string }
  | { kind: 'epic'; key: string }
  | { kind: 'inboxItem'; key: string; itemId: string };

/** The side panel's two sides: Details (Issue on lists) and the Assistant. */
export type PanelSide = 'details' | 'assistant';

/**
 * One window's side panel state (docs/ui-structure.md › Switched side
 * panels): which side shows, kept across pages and reloads, and the chat a
 * user picked for it (History, Move to sidebar) instead of the scope's
 * newest; `conversationId` null is a new chat not asked yet (New chat). A
 * picked chat lasts while its scope is shown (`scopeKey`; null for a
 * general chat: until the selection changes).
 */
export interface AssistantSideState {
  side: PanelSide;
  chosen: { conversationId: string | null; scopeKey: string | null } | null;
}

/** The issue a scope is about: the chat's key, and what `chosen` matches. */
export const scopeKeyOf = (scope: AssistantScope) => scope.key;

const STORAGE_KEY = 'relay.panelSide';

function readSide(): PanelSide {
  try {
    return localStorage.getItem(STORAGE_KEY) === '"assistant"'
      ? 'assistant'
      : 'details';
  } catch {
    return 'details';
  }
}

const state = createLocalStore<AssistantSideState>({
  side: readSide(),
  chosen: null,
});

function set(next: Partial<AssistantSideState>) {
  const value = { ...state.get(), ...next };
  state.set(value);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value.side));
  } catch {
    // Storage unavailable: keep it for this session.
  }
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
 * pick, Move to sidebar); `scopeKey` is its issue, null for a general chat.
 */
export function showInSidebar(conversationId: string, scopeKey: string | null) {
  set({ side: 'assistant', chosen: { conversationId, scopeKey } });
}

/**
 * A new chat for `scopeKey` (`assistant.newSidebarChat`): an empty one
 * until its first question or quick action starts it.
 */
export function showNewChat(scopeKey: string) {
  set({ side: 'assistant', chosen: { conversationId: null, scopeKey } });
}

/** Back to the scope's newest chat (a new selection). */
export function clearChosenChat() {
  set({ chosen: null });
}
