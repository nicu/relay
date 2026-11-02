// The side panel's Assistant: its History menu.

import type { ConversationSummary } from '../../shared/conversations';
import { formatAge } from '../../shared/format';
import type { MenuEntry } from '../hooks/useContextMenu';

/** History's heading. */
export const chatsHeading = (
  issueKey: string | undefined,
  ruleName: string | undefined,
) =>
  `Chats on ${issueKey ?? (ruleName !== undefined ? `“${ruleName}”` : 'this rule')}`;

/** The toolbar's History button, for what the chat shown is about. */
export function chatsLabel(
  issueKey: string | undefined,
  ruleName: string | undefined,
) {
  if (issueKey) return `Chats for ${issueKey}`;
  return ruleName !== undefined ? `Chats for “${ruleName}”` : 'Chats';
}

/** History: this scope's chats, each with its state, then New chat. */
export function historyEntries({
  heading,
  chats,
  shownId,
  now,
  markOf,
  onPick,
  onNew,
}: {
  heading: string;
  chats: readonly ConversationSummary[];
  shownId: string | undefined;
  now: number;
  /** What a chat's row shows of its state. */
  markOf: (chat: ConversationSummary) => MenuEntryStatus;
  onPick: (id: string) => void;
  onNew: () => void;
}): MenuEntry[] {
  return [
    { header: heading },
    ...chats.map((chat): MenuEntry => ({
      label: chat.conversation.title || 'Untitled chat',
      meta: formatAge(
        chat.handoff?.at ?? chat.last?.at ?? chat.conversation.updatedAt,
        now,
      ),
      status: markOf(chat),
      checked: chat.conversation.id === shownId,
      run: () => onPick(chat.conversation.id),
    })),
    ...(chats.length > 0 ? [{ separator: true } as const] : []),
    { label: 'New chat', run: onNew },
  ];
}

type MenuEntryStatus = Extract<MenuEntry, { label: string }>['status'];
