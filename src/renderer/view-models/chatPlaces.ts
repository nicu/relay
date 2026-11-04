// The places the chat shows in, as its ⋯ menu lists them.

/** Where the chat shows: under the details, over the page, its page. */
export type ChatPlaceView = 'dock' | 'float' | 'page';

/** The places, in the ⋯ menu's order, with their names. */
export const CHAT_PLACES = [
  { value: 'dock', icon: 'chat-dock', label: 'Dock in side panel' },
  { value: 'float', icon: 'chat-float', label: 'Float over the page' },
  { value: 'page', icon: 'chat-page', label: 'Open as a page' },
] as const;
