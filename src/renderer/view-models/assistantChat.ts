// The window's chat: its Chats menu (reference/assistant-sticky §7).

import type { TrailLevel } from '../../shared/assistant-chat';
import type { ConversationSummary } from '../../shared/conversations';
import { formatAge } from '../../shared/format';
import type { MenuEntry } from '../hooks/useContextMenu';

type MenuEntryStatus = Extract<MenuEntry, { label: string }>['status'];

/** A group of the Chats menu: what its chats are about, and them. */
export interface ChatGroup {
  heading: string;
  chats: readonly ConversationSummary[];
  /** Its chats are about different things: each row leads with its key. */
  keyed?: boolean;
}

/** A row's label: its title, led by its issue's key in a mixed group. */
function rowLabel(chat: ConversationSummary, keyed: boolean | undefined) {
  const title = chat.conversation.title || 'Untitled chat';
  const scope = chat.conversation.scope;
  const key =
    chat.conversation.issueKey ??
    (scope?.kind === 'epic' || scope?.kind === 'project'
      ? scope.key
      : undefined);
  return keyed && key ? `${key} · ${title}` : title;
}

/**
 * The About group's heading for what the side panel shows: `About APP-30`,
 * `About Relay Epic`, `About “Stale PRs”`.
 */
export function aboutHeading(level: TrailLevel) {
  return level.kind === 'rule'
    ? `About “${level.label}”`
    : `About ${level.label}`;
}

/**
 * Chats: All chats (the Assistant page) first, then its groups (the chats
 * about what the side panel shows, then Recent); each with its count and
 * its chats, newest first, the one shown checked. A group with no chats is
 * left out. Then New chat.
 */
export function chatHistoryEntries({
  groups,
  shownId,
  now,
  markOf,
  onPick,
  onNew,
  onAll,
  allShortcut,
}: {
  groups: readonly ChatGroup[];
  shownId: string | undefined;
  now: number;
  /** What a chat's row shows of its state. */
  markOf: (chat: ConversationSummary) => MenuEntryStatus;
  onPick: (chat: ConversationSummary) => void;
  onNew: () => void;
  onAll: () => void;
  allShortcut?: string;
}): MenuEntry[] {
  const listed = groups.filter((group) => group.chats.length > 0);
  return [
    { label: 'All chats', accelerator: allShortcut, run: onAll },
    { separator: true },
    ...listed.flatMap((group): MenuEntry[] => [
      { header: `${group.heading} · ${group.chats.length}` },
      ...group.chats.map((chat): MenuEntry => ({
        label: rowLabel(chat, group.keyed),
        meta: formatAge(
          chat.handoff?.at ?? chat.last?.at ?? chat.conversation.updatedAt,
          now,
        ),
        status: markOf(chat),
        checked: chat.conversation.id === shownId,
        run: () => onPick(chat),
      })),
    ]),
    ...(listed.length > 0 ? [{ separator: true } as const] : []),
    { label: 'New chat', run: onNew },
  ];
}

/** How many of the other chats Recent lists. */
const RECENT_MAX = 5;

/** Recent: the newest chats not already in `groups`. */
export function recentChats(
  all: readonly ConversationSummary[],
  groups: readonly ChatGroup[],
): ConversationSummary[] {
  const listed = new Set(
    groups.flatMap((group) => group.chats.map((c) => c.conversation.id)),
  );
  return all
    .filter((chat) => !listed.has(chat.conversation.id))
    .slice(0, RECENT_MAX);
}
