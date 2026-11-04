// The places the chat shows in, as its ⋯ menu lists them.

/**
 * Where the chat shows: under the details, as the side panel's tab beside
 * them, over the page, its page.
 */
export type ChatPlaceView = 'dock' | 'tab' | 'float' | 'page';

/** The places, in the ⋯ menu's order, with their names. */
export const CHAT_PLACES = [
  { value: 'dock', icon: 'chat-dock', label: 'Dock in side panel' },
  { value: 'tab', icon: 'chat-tab', label: 'Tab in side panel' },
  { value: 'float', icon: 'chat-float', label: 'Float over the page' },
  { value: 'page', icon: 'chat-page', label: 'Open as a page' },
] as const;
