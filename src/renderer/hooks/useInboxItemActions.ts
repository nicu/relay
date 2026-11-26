import type { InboxItem } from '../../shared/data/inbox';
import { itemActions } from '../view-models/inboxDetail';
import { assistantReady, runCommand } from './useCommands';

/** The buttons of an Inbox item's reason, wired to their commands. */
export function useInboxItemActions(item: InboxItem) {
  return itemActions(item, {
    assistantOn: assistantReady(),
    openConversation: ({ conversationId }) =>
      void runCommand('assistant.open', { chat: conversationId }),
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
