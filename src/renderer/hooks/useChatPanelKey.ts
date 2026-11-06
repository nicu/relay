import { createContext, useContext } from 'react';

/**
 * What the side panel shows (`pageScope`'s key), for the window's chat
 * wherever it's drawn: Chats lists the chats about it first, and a new
 * chat is about it until ✦ pins another.
 */
export const ChatPanelKey = createContext<string | null>(null);

export const useChatPanelKey = () => useContext(ChatPanelKey);

/**
 * The issues the page has selected or shows (its list's, its epic's, its
 * Inbox item's), first the side panel's: the `#` menu's This page group.
 */
export const ChatPageKeys = createContext<readonly string[]>([]);

export const useChatPageKeys = () => useContext(ChatPageKeys);
