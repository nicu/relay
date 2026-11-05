import {
  CHAT_START,
  newChat,
  showConversation,
  type AssistantChatState,
  type ChatPlace,
  type ChatPrefill,
} from '../../shared/assistant-chat';
import { createLocalStore, useLocalStore } from './localStore';

export type { AssistantScope } from '../../shared/pages';
export { ruleScope, scopeIssueOf } from '../../shared/pages';

/** Where the chat was last used, kept across launches (`⌘J` reopens it there). */
const PLACE_KEY = 'relay.assistant.place';

function storedPlace(): ChatPlace {
  try {
    const stored = localStorage.getItem(PLACE_KEY);
    return stored === 'float' || stored === 'tab' ? stored : 'dock';
  } catch {
    return 'dock';
  }
}

const state = createLocalStore<AssistantChatState>({
  ...CHAT_START,
  place: storedPlace(),
});

/** This window's chat (docs/ui-structure.md › The Assistant). */
export function useAssistantChat() {
  return useLocalStore(state);
}

/** The chat's state now, outside React. */
export const readAssistantChat = () => state.get();

/** Applies a change from `shared/assistant-chat` (or a few fields). */
export function updateAssistantChat(
  next:
    | Partial<AssistantChatState>
    | ((current: AssistantChatState) => AssistantChatState),
) {
  const current = state.get();
  const value =
    typeof next === 'function' ? next(current) : { ...current, ...next };
  if (value.place !== current.place) {
    try {
      localStorage.setItem(PLACE_KEY, value.place);
    } catch {
      // Storage unavailable: the place lasts this session.
    }
  }
  state.set(value);
}

/** Shows the chat (in its place, unfolded), optionally moved to `place`. */
export function openChat(place?: ChatPlace) {
  updateAssistantChat((current) => ({
    ...current,
    open: true,
    behind: false,
    minimised: false,
    place: place ?? current.place,
  }));
}

/**
 * Shows a conversation in the chat (a Chats pick, Move to sidebar,
 * `issue.openConversation`), opening it; null: a new chat.
 */
export function showChat(
  chat: { conversationId: string | null; key?: string | null },
  place?: ChatPlace,
) {
  updateAssistantChat((current) => ({
    ...(chat.conversationId
      ? showConversation(current, chat.conversationId)
      : newChat(current)),
    open: true,
    behind: false,
    minimised: false,
    place: place ?? current.place,
  }));
}

// ── ✦: a tag put in the box ─────────────────────────────────────────────

/** What ✦ asked the box to take, until the box takes it. */
const prefillRequest = createLocalStore<ChatPrefill | null>(null);

/** The box takes `#key` (now, or once the chat shows). */
export const requestChatPrefill = (prefill: ChatPrefill) =>
  prefillRequest.set(prefill);

/** The box's prefill waiting, and a way to say it was taken. */
export function useChatPrefill() {
  return [
    useLocalStore(prefillRequest),
    () => prefillRequest.set(null),
  ] as const;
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
 * came from, else to `fallback` (the page, the pill), once drawn.
 */
function giveFocusBack(hadFocus: boolean, fallback: string) {
  if (!hadFocus) return;
  const back = returnTo;
  returnTo = null;
  requestAnimationFrame(() => {
    if (back?.isConnected) back.focus();
    else
      document
        .querySelector<HTMLElement>(`[data-testid="${fallback}"]`)
        ?.focus();
  });
}

/** Closes the chat; focus in it goes back where it was before. */
export function closeChat() {
  const hadFocus = chatHasFocus();
  updateAssistantChat({ open: false, behind: false });
  giveFocusBack(hadFocus, 'window-frame-main');
}

/**
 * As the side panel's tab: the panel's own pane in front, the chat's tab
 * kept; focus in it goes back where it was before.
 */
export function putChatBehind() {
  const hadFocus = chatHasFocus();
  updateAssistantChat({ behind: true });
  giveFocusBack(hadFocus, 'window-frame-main');
}

/** Folds the floating chat to its pill; focus in it goes to the pill. */
export function minimiseChat() {
  const hadFocus = chatHasFocus();
  updateAssistantChat({ place: 'float', minimised: true });
  returnTo = null;
  giveFocusBack(hadFocus, 'assistant-pill');
}

/**
 * Whether an Assistant ask box (docked, floating or the page's) had focus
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
