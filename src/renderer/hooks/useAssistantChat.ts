import {
  CHAT_START,
  closeChatShown,
  newChat,
  showConversation,
  type AssistantChatState,
} from '../../shared/assistant-chat';
import { createLocalStore, useLocalStore } from './localStore';
import { runCommand } from './useCommands';

export type { AssistantScope } from '../../shared/pages';
export { ruleScope, scopeIssueOf } from '../../shared/pages';

const state = createLocalStore<AssistantChatState>(CHAT_START);

/** This window's chat (docs/ui-structure.md › The Assistant). */
export function useAssistantChat() {
  return useLocalStore(state);
}

/** Applies a change from `shared/assistant-chat` (or a few fields). */
export function updateAssistantChat(
  next:
    | Partial<AssistantChatState>
    | ((current: AssistantChatState) => AssistantChatState),
) {
  const current = state.get();
  state.set(
    typeof next === 'function' ? next(current) : { ...current, ...next },
  );
}

/** Shows the floating chat as it was. */
export function openChat() {
  updateAssistantChat({ open: true });
}

/**
 * Shows a conversation in the floating chat (a run, a Chats pick, the
 * page's chat coming back, `assistant.open { chat }`); null: a new chat.
 */
export function showChat(chat: { conversationId: string | null }) {
  updateAssistantChat((current) => ({
    ...(chat.conversationId
      ? showConversation(current, chat.conversationId)
      : newChat(current)),
    open: true,
  }));
}

// ── Focus: ⌘J into the chat, and back where it was on close ─────────────

/** Asks the chat shown to focus its box (each request a new number). */
const focusRequest = createLocalStore(0);
/** Where focus was when the chat was asked for, to go back to on close. */
let returnTo: HTMLElement | null = null;

/** The chat's element, while one shows. */
const chatElement = () =>
  document.querySelector<HTMLElement>('[data-testid="assistant-chat"]');

/** Whether focus is in the chat now. */
export const chatHasFocus = () =>
  !!chatElement()?.contains(document.activeElement);

/** Focus goes to the chat's box (now, or once it shows). */
export function requestChatFocus() {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    active !== document.body &&
    !chatElement()?.contains(active)
  ) {
    returnTo = active;
  }
  // Shown already: into its box at once, so no typed key is lost.
  chatElement()
    ?.querySelector<HTMLElement>('[contenteditable="true"]')
    ?.focus();
  focusRequest.set(focusRequest.get() + 1);
}

/** The focus requests, for the chat shown to answer. */
export const useChatFocusRequest = () => useLocalStore(focusRequest);

/** Focus came into the chat from `from` (a click, Tab): back there on close. */
export function noteFocusFrom(from: EventTarget | null) {
  if (
    from instanceof HTMLElement &&
    from !== document.body &&
    !chatElement()?.contains(from)
  ) {
    returnTo = from;
  }
}

/**
 * After the chat closes or folds, focus that was in it goes back where it
 * came from, else to `fallback` (the page, the pill), once drawn: not when
 * the chat was asked for again meanwhile (⌘J right after Esc), which keeps
 * its box focused.
 */
function giveFocusBack(hadFocus: boolean, fallback: string) {
  if (!hadFocus) return;
  const back = returnTo;
  returnTo = null;
  const asked = focusRequest.get();
  requestAnimationFrame(() => {
    if (focusRequest.get() !== asked) return;
    if (back?.isConnected) back.focus();
    else
      document
        .querySelector<HTMLElement>(`[data-testid="${fallback}"]`)
        ?.focus();
  });
}

/**
 * Closes the floating chat (×): its status bar tab goes too, whatever it
 * waits on, across restarts (`assistant.closeRun`); the chat stays in Chats, the next ⌘J is a new chat. Focus in
 * it goes back where it was before.
 */
export function closeChat() {
  const hadFocus = chatHasFocus();
  const id = state.get().conversationId;
  if (id) void runCommand('assistant.closeRun', { conversationId: id });
  updateAssistantChat(closeChatShown);
  giveFocusBack(hadFocus, 'window-frame-main');
}

/**
 * Folds the floating chat away (Minimise; ⌘J brings it back as it was);
 * focus in it goes back where it was before.
 */
export function hideChat() {
  const hadFocus = chatHasFocus();
  updateAssistantChat({ open: false });
  giveFocusBack(hadFocus, 'window-frame-main');
}

/**
 * Whether an Assistant ask box (floating or the page's) had focus
 * last: a box drawn again (a chat just started under it) takes it back.
 * Focus lost with the box itself (no next element) doesn't count as moved.
 */
let boxFocused = false;
const isBox = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest('[data-testid="editor-ask-the-assistant"]');
if (typeof document !== 'undefined') {
  document.addEventListener('focusin', (event) => {
    boxFocused = isBox(event.target);
  });
  document.addEventListener('focusout', (event) => {
    if (event.relatedTarget) boxFocused = isBox(event.relatedTarget);
  });
}
export const boxHadFocus = () => boxFocused;

/** The chat the window's chat showed last (its id), for the page to match. */
let lastShown: string | null = null;
export const noteChatShown = (id: string | null) => {
  lastShown = id;
};
export const chatShownLast = () => lastShown;
