import {
  CHAT_START,
  closeTab,
  newChat,
  showConversation,
  type AssistantChatState,
} from '../../shared/assistant-chat';
import { createLocalStore, useLocalStore } from './localStore';
import { readStore } from './useStore';

export type { AssistantScope } from '../../shared/pages';
export { ruleScope, scopeIssueOf } from '../../shared/pages';

/** Where the chat tabs were kept before each account had its own. */
const LEGACY_TABS_KEY = 'relay.assistant.tabs';

/**
 * The status bar's chat tabs, kept across launches, per account: they name
 * its conversations. Read as the page loads, and a switch reloads it.
 */
const TABS_KEY = `${LEGACY_TABS_KEY}@${shownAccount()}`;

function shownAccount() {
  try {
    return (
      (readStore('accounts') ?? []).find((account) => account.shown)?.key ?? ''
    );
  } catch {
    // No app around it (a test): one set of tabs.
    return '';
  }
}

function storedTabs(): string[] {
  try {
    // The tabs kept before go to the first account that opens since.
    const legacy = localStorage.getItem(LEGACY_TABS_KEY);
    if (legacy !== null && localStorage.getItem(TABS_KEY) === null) {
      localStorage.setItem(TABS_KEY, legacy);
    }
    localStorage.removeItem(LEGACY_TABS_KEY);
    const stored: unknown = JSON.parse(localStorage.getItem(TABS_KEY) ?? '[]');
    return Array.isArray(stored)
      ? stored.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

const state = createLocalStore<AssistantChatState>({
  ...CHAT_START,
  tabs: storedTabs(),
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
  if (value.tabs !== current.tabs) {
    try {
      localStorage.setItem(TABS_KEY, JSON.stringify(value.tabs));
    } catch {
      // Storage unavailable: the tabs last this session.
    }
  }
  state.set(value);
}

/** Shows the floating chat as it was. */
export function openChat() {
  updateAssistantChat({ open: true });
}

/**
 * Shows a conversation in the floating chat (a tab, a Chats pick, the
 * page's chat coming back, `issue.openConversation`); null: a new chat.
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

/**
 * Closes the floating chat (×, Esc) and its tab (the chat stays in Chats);
 * focus in it goes back where it was before.
 */
export function closeChat() {
  const hadFocus = chatHasFocus();
  updateAssistantChat((now) =>
    now.conversationId
      ? closeTab(now, now.conversationId)
      : { ...now, open: false },
  );
  giveFocusBack(hadFocus, 'window-frame-main');
}

/**
 * Folds the floating chat into its status bar tab (Minimise); focus in it
 * goes back where it was before.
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
