// Chats, the menu of chats (reference/assistant-sticky §7): the status bar's
// and the Assistant page's title's.

import type { TrailLevel } from '../../shared/assistant-chat';
import { DAY_MS } from '../../shared/calendar';
import type { ConversationSummary } from '../../shared/conversations';
import { formatAge } from '../../shared/format';
import type { MenuEntry } from '../hooks/useContextMenu';

type MenuEntryStatus = Extract<MenuEntry, { label: string }>['status'];

/** A group of the Chats menu: what its chats are about, and them. */
export interface ChatGroup {
  heading: string;
  chats: readonly ConversationSummary[];
}

/** A row's label: its title, led by its issue's key in a mixed group. */
function rowLabel(chat: ConversationSummary, keyed: boolean) {
  const title = chat.conversation.title || 'Untitled chat';
  const scope = chat.conversation.scope;
  const key = scope?.kind === 'project' ? scope.key : chat.conversation.tags[0];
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

/** What a chat's row needs besides the chat. */
export interface ChatRowOptions {
  /** The chat shown: its row is checked. */
  shownId: string | undefined;
  now: number;
  /** What a chat's row shows of its state. */
  markOf: (chat: ConversationSummary) => MenuEntryStatus;
  onPick: (chat: ConversationSummary) => void;
}

/** A chat's row: its title (keyed: led by its key), its state and age. */
function chatEntry(
  chat: ConversationSummary,
  keyed: boolean,
  { shownId, now, markOf, onPick }: ChatRowOptions,
): MenuEntry {
  return {
    label: rowLabel(chat, keyed),
    meta: formatAge(
      chat.handoff?.at ?? chat.last?.at ?? chat.conversation.updatedAt,
      now,
    ),
    status: markOf(chat),
    checked: chat.conversation.id === shownId,
    run: () => onPick(chat),
  };
}

/**
 * Chats' rows before its pages of every chat: All chats (the Assistant
 * page; none on it), New chat, then the About group with its count.
 */
export function chatMenuLead({
  about,
  onNew,
  onAll,
  allShortcut,
  ...row
}: ChatRowOptions & {
  /** The chats about what the side panel shows (the status bar's). */
  about?: ChatGroup;
  onNew: () => void;
  onAll?: () => void;
  allShortcut?: string;
}): MenuEntry[] {
  return [
    ...(onAll
      ? [{ label: 'All chats', accelerator: allShortcut, run: onAll }]
      : []),
    { label: 'New chat', run: onNew },
    ...(about && about.chats.length > 0
      ? [
          { separator: true } as const,
          { header: `${about.heading} · ${about.chats.length}` },
          ...about.chats.map((chat) => chatEntry(chat, false, row)),
        ]
      : []),
  ];
}

/** When a chat last moved, as Chats heads it (Linear's): by calendar day, then age. */
export function chatDateHeading(at: number, now: number): string {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const start = today.getTime();
  if (at >= start) return 'Today';
  if (at >= start - DAY_MS) return 'Yesterday';
  if (at >= start - 6 * DAY_MS) return 'This week';
  if (at >= start - 29 * DAY_MS) return 'This month';
  return 'Older';
}

/**
 * Chats newest first under their date headings (`chatDateHeading`, by
 * when each last moved, the order they come in), each led by its key.
 */
export function chatDateEntries(
  chats: readonly ConversationSummary[],
  row: ChatRowOptions,
): MenuEntry[] {
  let heading = '';
  return chats.flatMap((chat): MenuEntry[] => {
    const next = chatDateHeading(chat.conversation.updatedAt, row.now);
    const entry = chatEntry(chat, true, row);
    if (next === heading) return [entry];
    heading = next;
    return [{ header: next }, entry];
  });
}
