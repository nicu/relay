import { captureIdOf } from '../../shared/capture';
import type { InboxItem } from '../../shared/data/inbox';
import { itemActions, type ItemHandlers } from '../view-models/inboxDetail';
import { assistantReady, runCommand } from './useCommands';
import type { McpRequestDecision } from './useMcpRequestDecision';

/** Approves what a rule asked; a move that wants more opens its dialog. */
async function approveAsk(id: string, key: string | undefined) {
  try {
    const outcome = await runCommand('inbox.approveAsk', { id });
    if (outcome?.state === 'asks' && key) {
      void runCommand('issue.moveWithFields', {
        key,
        statusId: outcome.to.id,
        prepared: { to: outcome.to, asks: outcome.asks },
        approves: id,
      });
    }
  } catch (error) {
    void runCommand('app.toast', {
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

/** The buttons of an Inbox item's reason, wired to their commands. */
export function useInboxItemActions(
  item: InboxItem,
  decision: McpRequestDecision,
  /** The item's change set under review: its Apply and Dismiss. */
  changeSet?: ItemHandlers['changeSet'],
) {
  return itemActions(item, {
    changeSet,
    assistantOn: assistantReady(),
    approveRequest: decision.approve,
    denyRequest: decision.deny,
    approveAsk: (id, key) => void approveAsk(id, key),
    openConversation: ({ conversationId }) =>
      void runCommand('assistant.showConversation', { id: conversationId }),
    done: () => void runCommand('inbox.done', undefined),
    logTime: (day) => {
      void runCommand('nav.open', { page: 'week' });
      if (day) void runCommand('week.showDay', { date: day });
    },
    openWeek: () => void runCommand('nav.open', { page: 'week' }),
    showStandup: (date) => void runCommand('standup.show', { date }),
    copyStandup: (date) => void runCommand('standup.copy', { date }),
    commentOn: (key) => {
      const id = captureIdOf(item.id);
      if (!id) return;
      void runCommand('capture.comment', { id, key }).catch((error: unknown) =>
        runCommand('app.toast', {
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    },
    captureCommand: (id) => void runCommand(id, undefined),
  });
}
