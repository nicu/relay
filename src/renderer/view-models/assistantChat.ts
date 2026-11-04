// The window's chat: its Chats menu (reference/assistant-sticky §7) and
// its tabs.

import {
  keyScope,
  type ChatTab,
  type TrailLevel,
} from '../../shared/assistant-chat';
import type { ConversationSummary } from '../../shared/conversations';
import { formatAge } from '../../shared/format';
import type { MenuEntry } from '../hooks/useContextMenu';
import type { IconName } from '../primitives';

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

/** A group's heading for a trail level: `This issue APP-30`, the project's name. */
export function groupHeading(level: TrailLevel) {
  switch (level.kind) {
    case 'issue':
      return `This issue ${level.label}`;
    case 'epic':
      return `This epic ${level.label}`;
    case 'rule':
      return `This rule “${level.label}”`;
    default:
      return level.label;
  }
}

/**
 * Chats: All chats (the Assistant page) first, then one group per level of
 * the chat's trail (this issue, this epic, the project), Recent (the newest
 * of the others) and General; each with its count and its chats, newest
 * first, the one shown checked. A group with no chats is left out. Then New
 * chat about the chat's scope.
 */
export function chatHistoryEntries({
  groups,
  shownId,
  now,
  markOf,
  onPick,
  newLabel,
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
  /** `New chat about APP-30`. */
  newLabel: string;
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
    { label: newLabel, run: onNew },
  ];
}

/** What New chat is about, in the Chats menu: `New chat about APP-30`. */
export function newChatLabel(level: TrailLevel | undefined) {
  return level && level.kind !== 'general'
    ? `New chat about ${level.label}`
    : 'New chat';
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

/** A tab of the chat's strip, as drawn. */
export interface ChatTabView {
  /** Stable while it's in the strip: `pin-0`, `selection`. */
  id: string;
  /** A pinned tab's index; null: the selection's. */
  index: number | null;
  /** Its scope: an issue's key (in mono), a project's or a rule's name. */
  label: string;
  mono: boolean;
  lead?: IconName;
  /** Its chat's title, as the tooltip. */
  title?: string;
  active: boolean;
  pinned: boolean;
}

/** A tab's name and mark for its scope key. */
function tabName(
  key: string | null,
  projectName: (projectKey: string) => string | undefined,
  ruleName: (ruleId: string) => string | undefined,
): { label: string; lead?: IconName; mono?: boolean } {
  if (key === null) return { label: 'General', lead: 'sparkle' };
  const scope = keyScope(key);
  if (scope?.kind === 'project') {
    return { label: projectName(scope.key) ?? scope.key, lead: 'board' };
  }
  if (scope?.kind === 'rule') {
    return { label: ruleName(scope.id) ?? 'Rule', lead: 'rule' };
  }
  return { label: key, mono: true };
}

/**
 * The strip's tabs (`chatTabs`) by their scope: an issue's or an epic's
 * key, a project's or a rule's name, `General`; the one shown titled by
 * its chat.
 */
export function chatTabViews(
  tabs: readonly ChatTab[],
  {
    projectName,
    ruleName,
    shownTitle,
  }: {
    projectName: (projectKey: string) => string | undefined;
    ruleName: (ruleId: string) => string | undefined;
    shownTitle?: string;
  },
): ChatTabView[] {
  return tabs.map(({ pin, index, active }) => {
    const named = tabName(pin.key, projectName, ruleName);
    return {
      id: index === null ? 'selection' : `pin-${index}`,
      index,
      mono: false,
      ...named,
      title: active ? shownTitle : undefined,
      active,
      pinned: index !== null,
    };
  });
}
