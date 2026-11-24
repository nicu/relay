import type { InboxItem } from '../../shared/data/inbox';
import { itemActions } from '../view-models/inboxDetail';
import { assistantReady, runCommand } from './useCommands';
import { errorMessage } from '../../shared/errors';

/** Approves what a rule asked; a move that wants more opens its dialog. */
async function approveAsk(id: string, key: string | undefined) {
  try {
    const outcome = await runCommand('inbox.approveAsk', { id });
    if (outcome?.state === 'asks' && key) {
      void runCommand('issues.moveWithFields', {
        key,
        statusId: outcome.to.id,
        prepared: { to: outcome.to, asks: outcome.asks },
        approves: id,
      });
    }
  } catch (error) {
    void runCommand('app.toast', {
      message: errorMessage(error),
    });
  }
}

/** The buttons of an Inbox item's reason, wired to their commands. */
export function useInboxItemActions(item: InboxItem) {
  return itemActions(item, {
    assistantOn: assistantReady(),
    approveAsk: (id, key) => void approveAsk(id, key),
    openConversation: ({ conversationId }) =>
      void runCommand('assistant.showChat', { id: conversationId }),
    done: () => void runCommand('inbox.doneSelected', undefined),
    logTime: (day) => {
      void runCommand('nav.open', { page: 'timesheet' });
      if (day) void runCommand('timesheet.showDay', { date: day });
    },
    openWeek: () => void runCommand('nav.open', { page: 'timesheet' }),
    showStandup: (date) => void runCommand('standup.show', { date }),
    copyStandup: (date) => void runCommand('standup.copy', { date }),
  });
}
