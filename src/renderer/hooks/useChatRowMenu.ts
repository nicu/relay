import { commandEntry } from '../view-models/commandEntry';
import {
  chatTarget,
  type ConversationSummary,
} from '../../shared/conversations';
import { runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { issueMenu, useIssueEntries } from './useIssueLinks';
import { usePlatform } from './usePlatform';

/**
 * A history row's menu: it opens the chat, since its commands act on the
 * open one. A chat for one issue has the issue's block first, as every row
 * with a key has it; then its own.
 */
export function useChatRowMenu(open: (id: string) => void) {
  const { acceleratorFor } = usePlatform();
  const entriesFor = useIssueEntries();
  const openMenu = useContextMenu();
  return (summary: ConversationSummary, at?: { x: number; y: number }) => {
    open(summary.conversation.id);
    const key = chatTarget(summary.conversation);
    const own: MenuEntry[] = [
      commandEntry(
        'assistant.open',
        () => void runCommand('assistant.open', { size: 'float' }),
        {
          label: 'Float over the page',
          accelerator: acceleratorFor('assistant.open#swap'),
        },
      ),
      { separator: true },
      commandEntry(
        'assistant.deleteChat',
        () => void runCommand('assistant.deleteChat', undefined),
        {
          label: 'Delete',
          accelerator: acceleratorFor('assistant.deleteChat'),
        },
      ),
    ];
    const entries: MenuEntry[] = key
      ? issueMenu(key, entriesFor(key, { localKeys: false }), {
          trailing: own,
        })
      : [{ header: summary.conversation.title || 'Chat' }, ...own];
    void openMenu(entries, at);
  };
}
