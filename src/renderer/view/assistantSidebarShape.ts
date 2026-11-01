// The side panel's Assistant: which chat shows, and its History menu.

import type { ConversationPlace } from '../../shared/conversation-place';
import type {
  ConversationDetail,
  ConversationScope,
  ConversationSummary,
} from '../../shared/conversations';
import { formatAge } from '../../shared/format';
import type { QuickActionPlace } from '../../shared/recipes';
import type {
  AssistantScope,
  AssistantSideState,
} from '../hooks/useAssistantSide';
import type { MenuEntry } from '../hooks/useContextMenu';

/** The chat asked for: a general one moved here, else this scope's pick. */
export function chatPick(side: AssistantSideState, key: string) {
  if (side.general !== null) return { conversationId: side.general };
  return key in side.chats ? { conversationId: side.chats[key] } : null;
}

/** The recipes a side panel offers, by what it's about. */
export function recipesPlaceOf(scope: AssistantScope): QuickActionPlace {
  if (scope.kind === 'inboxItem') return 'inbox';
  return scope.kind === 'rule' ? 'general' : 'issue';
}

/** Where the side panel's chat is, loaded or not. */
export function sidebarPlace({
  detail,
  key,
  ruleChat,
  conversationId,
  fresh,
  subject,
}: {
  detail: ConversationDetail | null;
  /** The scope's key: its issue, while no chat is loaded. */
  key: string;
  ruleChat: ConversationScope | undefined;
  /** Picked but not loaded yet: that chat's turn, not the issue's. */
  conversationId: string | undefined;
  fresh: boolean;
  subject: string | undefined;
}): ConversationPlace {
  const issueKey = detail?.conversation.issueKey;
  if (issueKey) return { issueKey, detail };
  if (detail) return { issueKey: undefined, detail, subject };
  if (ruleChat) {
    return {
      issueKey: undefined,
      detail: null,
      scope: ruleChat,
      conversationId,
      fresh,
      subject,
    };
  }
  return { issueKey: key, detail: null, conversationId, fresh };
}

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
