import {
  chatState,
  type AssistantTurn,
  type ChatState,
} from '../../shared/assistant';
import type { ConversationSummary } from '../../shared/conversations';

/**
 * What a run's mark says: its chat's state, or `answered`, an answer that
 * came while its chat wasn't shown.
 */
export type ChatMark = ChatState | 'answered';

/** One run in the status bar: a chat the Assistant is busy with or done for you. */
export interface ChatRunView {
  id: string;
  title: string;
  /** Answering, needing you (a question, a draft to review), or an answer not seen yet. */
  mark: ChatMark;
}

/**
 * The status bar's runs (docs/assistant.md › Where it shows): every chat
 * the Assistant is answering in, waiting on you in (a question, a draft
 * to review), or has an answer you haven't seen yet, in the chats' order.
 * A quiet chat isn't one, nor a closed one; Chats lists them all.
 */
export function chatRunsView({
  chats,
  turns,
  answered,
  closed = [],
}: {
  /** The chats that can be runs (`ConversationFilter.runs`), newest first; undefined while loading. */
  chats: readonly ConversationSummary[] | undefined;
  turns: Record<string, AssistantTurn> | undefined;
  /** Chats with an answer that came while they weren't shown. */
  answered: ReadonlySet<string>;
  /** Chats closed with × (`AssistantChatState.closed`): no run. */
  closed?: readonly string[];
}): ChatRunView[] {
  return (chats ?? []).flatMap((row) => {
    const { id } = row.conversation;
    if (closed.includes(id)) return [];
    const mark: ChatMark | null =
      chatState(turns, id, row.hasDraft) ??
      (answered.has(id) ? 'answered' : null);
    return mark ? [{ id, title: row.conversation.title || 'Chat', mark }] : [];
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
