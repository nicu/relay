import { chatState } from '../../shared/assistant';
import type { ConversationSummary } from '../../shared/conversations';
import { useChatCommands } from '../hooks/useChatCommands';
import { useChatPanelKey } from '../hooks/useChatPanelKey';
import { useChatTabs } from '../hooks/useChatTabs';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useWindowChat } from '../hooks/useWindowChat';
import { StatusBarLayout } from '../layouts/StatusBarLayout';
import { StatusErrorsPresenter } from '../presenters/StatusErrorsPresenter';
import { AssistantChatMarkPresenter } from '../presenters/AssistantChatMarkPresenter';
import { ChatTabsPresenter } from '../presenters/ChatTabsPresenter';

/**
 * The window's status bar, under the page and the side panel. Its start
 * warns of errors recorded since the Errors page last showed, and opens it
 * (`nav.errors`); nothing shows while there are none. Its end is
 * the Assistant's (once a model is set up): the chats as tabs, ✦ for a
 * new chat and Chats. A tab shows its chat in the floating chat, or folds
 * it back (`assistant.showTab`); a middle-click or its menu closes it
 * (`assistant.closeTab`). Handles the window chat's commands
 * (`useChatCommands`), so Chats opens from its button.
 */
export function StatusBarContainer({
  assistantOn,
  chatShown,
}: {
  assistantOn: boolean;
  /** The floating chat shows. */
  chatShown: boolean;
}) {
  const errors = useStore('errors.unseen');
  return (
    <StatusBarLayout
      start={
        errors > 0 && (
          <StatusErrorsPresenter
            count={errors}
            onOpen={() => void runCommand('nav.errors', undefined)}
          />
        )
      }
      end={assistantOn && <AssistantTabsContainer shown={chatShown} />}
    />
  );
}

function AssistantTabsContainer({ shown }: { shown: boolean }) {
  const { shortcutFor } = usePlatform();
  const panelKey = useChatPanelKey();
  const chat = useWindowChat();
  const tabs = useChatTabs(shown);
  const openMenu = useContextMenu();

  // Chats: each with its state, as the Assistant page's rows.
  const turns = useStore('assistant.turns');
  const markOf = (row: ConversationSummary) => {
    const state = chatState(turns, row.conversation.id, row.hasDraft);
    return state || row.handoff ? (
      <AssistantChatMarkPresenter state={state} />
    ) : undefined;
  };
  const history = useChatCommands(chat, panelKey, markOf);

  const close = (conversationId: string) =>
    void runCommand('assistant.closeTab', { conversationId });
  const tabMenu = (id: string, at: { x: number; y: number }) =>
    void openMenu(
      [
        {
          label: 'Show',
          run: () =>
            void runCommand('assistant.showTab', { conversationId: id }),
        },
        { separator: true },
        { label: 'Close Tab', run: () => close(id) },
        {
          label: 'Close Other Tabs',
          enabled: tabs.tabs.length > 1,
          run: () => {
            for (const tab of tabs.tabs) if (tab.id !== id) close(tab.id);
          },
        },
      ],
      at,
      { label: 'Chat tab' },
    );

  return (
    <ChatTabsPresenter
      tabs={tabs.tabs}
      active={tabs.active}
      newShown={tabs.newShown}
      onShow={(conversationId) =>
        void runCommand('assistant.showTab', { conversationId })
      }
      onClose={close}
      onTabMenu={tabMenu}
      onNew={() =>
        void runCommand(
          tabs.newShown ? 'assistant.minimise' : 'assistant.newSidebarChat',
          undefined,
        )
      }
      newShortcut={shortcutFor('assistant.newSidebarChat')}
      historyRef={history.buttonRef}
      historyOpen={history.open}
      onHistory={() => void runCommand('assistant.history', undefined)}
      onSkills={() => void runCommand('nav.skills', undefined)}
    />
  );
}
