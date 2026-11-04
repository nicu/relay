import { createLocalStore, useLocalStore } from './localStore';

/**
 * The Assistant page's state, shared by its list (main area), the open
 * conversation (right panel) and the window's commands
 * (`assistant.openConversation`, `assistant.newConversation`).
 */
export interface ConversationCursor {
  /** The conversation open in the panel. */
  current: string | null;
  /** The New conversation dialog is open. */
  composing: boolean;
}

const cursor = createLocalStore<ConversationCursor>({
  current: null,
  composing: false,
});

function set(next: Partial<ConversationCursor>) {
  cursor.set({ ...cursor.get(), ...next });
}

/** Which conversation is open, and a way to change it. One per window. */
export function useConversationCursor() {
  return [useLocalStore(cursor), set] as const;
}

/** Opens a conversation in the panel (from outside React too). */
export function selectConversation(id: string | null) {
  set({ current: id });
}
