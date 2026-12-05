import { useRef } from 'react';
import type { ConversationSummary } from '../../shared/conversations';
import { readOnce } from '../data/client';
import {
  chatDateEntries,
  chatMenuLead,
  type ChatGroup,
} from '../view-models/assistantChat';
import { useChatMarkOf } from './useChatMarkOf';
import { runCommand } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useNow } from './useNow';

/** Chats Chats reads at a time. */
const PAGE = 50;

/**
 * Chats, the menu of every chat (the status bar's, the Assistant page's
 * title's): All chats (elsewhere than the page), New chat and the About
 * group, then every chat newest first under date headings, read a page at
 * a time as it scrolls (`MenuOptions.pages`). Typing searches them all in
 * main: titles, tags and what was said. Returns its menu button.
 */
export function useChatMenu() {
  const menu = useMenuButton();
  const now = useNow(60_000);
  // Marks as the turns are when a page comes, not when the menu opened.
  const markOf = useChatMarkOf();
  const latestMark = useRef(markOf);
  latestMark.current = markOf;

  const show = ({
    shownId,
    onPick,
    about,
    onAll,
    allShortcut,
  }: {
    shownId: string | undefined;
    onPick: (chat: ConversationSummary) => void;
    /** The chats about what the side panel shows: listed first, once. */
    about?: ChatGroup;
    onAll?: () => void;
    allShortcut?: string;
  }) => {
    const row = {
      shownId,
      now,
      markOf: (chat: ConversationSummary) => latestMark.current(chat),
      onPick,
    };
    const listed = new Set(about?.chats.map((chat) => chat.conversation.id));
    return menu.show(
      chatMenuLead({
        ...row,
        about,
        onNew: () => void runCommand('assistant.new', undefined),
        onAll,
        allShortcut,
      }),
      {
        label: 'Chats',
        search: 'Search chats…',
        pages: {
          size: PAGE,
          read: async (query, limit) => {
            const page = await readOnce('conversations', {
              filter: query ? { text: query } : undefined,
              limit,
            });
            // About's chats are above; a search lists every match.
            const chats = query
              ? page.items
              : page.items.filter((chat) => !listed.has(chat.conversation.id));
            return { entries: chatDateEntries(chats, row), more: page.more };
          },
        },
      },
    );
  };
  return { ...menu, show };
}
