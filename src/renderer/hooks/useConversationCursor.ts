import { useEffect, useRef } from 'react';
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

// ── An issue's Assistant tab, asked for by `issue.openConversation` ─────

/** The issue whose panel should show its Assistant tab next. */
const tabRequest = createLocalStore<{ key: string } | null>(null);
/** Issues an issue panel shows in this window now, with how many panels. */
const shownPanels = new Map<string, number>();

/**
 * Asks the panel showing `key` to bring its Assistant tab forward (now, or
 * once it mounts). False when no panel shows it yet: the caller opens it.
 */
export function requestConversationTab(key: string): boolean {
  tabRequest.set({ key });
  return (shownPanels.get(key) ?? 0) > 0;
}

/**
 * For an issue panel: `show` brings its Assistant tab forward whenever
 * `issue.openConversation` asks for its issue, including just before it
 * mounted (the issue was opened to show it).
 */
export function useConversationTab(issueKey: string, show: () => void) {
  const request = useLocalStore(tabRequest);
  const showRef = useRef(show);
  showRef.current = show;
  useEffect(() => {
    shownPanels.set(issueKey, (shownPanels.get(issueKey) ?? 0) + 1);
    return () => {
      const left = (shownPanels.get(issueKey) ?? 1) - 1;
      if (left > 0) shownPanels.set(issueKey, left);
      else shownPanels.delete(issueKey);
    };
  }, [issueKey]);
  useEffect(() => {
    if (request?.key !== issueKey) return;
    tabRequest.set(null);
    showRef.current();
  }, [request, issueKey]);
}
