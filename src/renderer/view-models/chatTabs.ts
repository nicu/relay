import {
  chatState,
  type AssistantTurn,
  type ChatState,
} from '../../shared/assistant';
import type { ConversationSummary } from '../../shared/conversations';

/**
 * What a chat's mark says: its state, or (a status bar tab) `answered`, an
 * answer that came while it wasn't shown.
 */
export type ChatMark = ChatState | 'answered';

/** One chat tab in the status bar. */
export interface ChatTabView {
  id: string;
  title: string;
  /** Answering, needing you, or an answer not seen yet; none: quiet. */
  mark: ChatMark | null;
}

/**
 * The status bar's tabs, in their order: each chat's title and mark. A
 * tab whose chat is gone (deleted) is left out once the chats have loaded.
 */
export function chatTabsView({
  tabs,
  chats,
  turns,
  answered,
}: {
  tabs: readonly string[];
  /** Every chat; undefined while loading (titles wait, nothing dropped). */
  chats: readonly ConversationSummary[] | undefined;
  turns: Record<string, AssistantTurn> | undefined;
  /** Chats with an answer that came while they weren't shown. */
  answered: ReadonlySet<string>;
}): ChatTabView[] {
  const byId = new Map(chats?.map((row) => [row.conversation.id, row]));
  return tabs.flatMap((id) => {
    const row = byId.get(id);
    if (chats && !row) return [];
    const state = chatState(turns, id, row?.hasDraft ?? false);
    return [
      {
        id,
        title: row?.conversation.title || 'Chat',
        mark: state ?? (answered.has(id) ? 'answered' : null),
      },
    ];
  });
}

/** The chats answering now (a turn queued or running). */
export function answeringIds(
  turns: Record<string, AssistantTurn> | undefined,
): Set<string> {
  const ids = new Set<string>();
  for (const turn of Object.values(turns ?? {})) {
    if (turn.state === 'queued' || turn.state === 'running') {
      ids.add(turn.conversationId);
    }
  }
  return ids;
}

/**
 * After the turns change: the chats whose answer just finished (answering
 * before, not now) while not shown join `answered`; the chat shown leaves
 * it.
 */
export function nextAnswered(
  answered: ReadonlySet<string>,
  before: ReadonlySet<string>,
  now: ReadonlySet<string>,
  shownId: string | null,
): Set<string> {
  const next = new Set(answered);
  for (const id of before) {
    if (!now.has(id) && id !== shownId) next.add(id);
  }
  if (shownId) next.delete(shownId);
  return next;
}
