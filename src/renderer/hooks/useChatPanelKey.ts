import { createContext, useContext } from 'react';

/**
 * What the side panel shows (`pageScope`'s key), for the window's chat
 * wherever it's drawn: Chats lists the chats about it first.
 */
export const ChatPanelKey = createContext<string | null>(null);

export const useChatPanelKey = () => useContext(ChatPanelKey);
