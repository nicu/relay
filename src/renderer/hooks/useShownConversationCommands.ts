import { newestPlainAnswer } from '../../shared/conversation-place';
import type { ConversationMessage } from '../../shared/conversations';
import type { ConversationActions } from '../view-models/conversationMessage';
import { useCommandHandler } from './useCommands';

/**
 * The shown conversation's commands (⌘K and keys), on its newest waiting
 * draft, its newest answer, or the turn in progress. Add as comment resolves
 * which answer, then `assistant.postAnswer` posts it, with or without a
 * window.
 */
export function useShownConversationCommands({
  actions,
  messages,
  waitingId,
  lastId,
  editingId,
  turning,
  stoppable,
  issueKey,
}: {
  actions: ConversationActions;
  messages: readonly ConversationMessage[];
  waitingId: string | undefined;
  lastId: string | undefined;
  /** The answer being edited in place. */
  editingId: string | undefined;
  /** A turn is queued or running. */
  turning: boolean;
  /** That turn can be stopped: its chat exists. */
  stoppable: boolean;
  issueKey: string | undefined;
}) {
  useCommandHandler(
    'assistant.applyReplyDraftSelected',
    () => waitingId && actions.apply(waitingId),
    !!waitingId,
  );
  useCommandHandler(
    'assistant.editReplyDraftSelected',
    () => waitingId && actions.startEdit(waitingId),
    !!waitingId && editingId !== waitingId,
  );
  useCommandHandler(
    'assistant.discardReplyDraftSelected',
    () => waitingId && actions.discard(waitingId),
    !!waitingId,
  );
  useCommandHandler(
    'assistant.regenerateSelected',
    () => lastId && actions.regenerate(lastId),
    !!lastId && !turning,
  );
  const newest = newestPlainAnswer(messages);
  useCommandHandler(
    'assistant.addAsComment',
    (params) => {
      const id = params?.messageId ?? newest?.id;
      if (id) actions.postAsComment(id);
    },
    !!newest && !!issueKey,
  );
  useCommandHandler(
    'assistant.stopSelected',
    () => actions.stop(),
    turning && stoppable,
  );
}
