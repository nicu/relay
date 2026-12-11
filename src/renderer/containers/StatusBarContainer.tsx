import { commandEntry } from '../view-models/commandEntry';
import { useChatCommands } from '../hooks/useChatCommands';
import { useChatPanelKey } from '../hooks/useChatPanelKey';
import { useChatRuns } from '../hooks/useChatRuns';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { usePlatform } from '../hooks/usePlatform';
import { useWindowChat } from '../hooks/useWindowChat';
import { StatusBarLayout } from '../layouts/StatusBarLayout';
import { ChatRunsPresenter } from '../presenters/ChatRunsPresenter';

/**
 * The window's status bar, under the page and the side panel, while it has
 * something to show: the Assistant's, once a model is set up. Its runs (the
 * chats it is answering in, waiting on you in, or has an answer you haven't
 * seen in), ✦ for the chat (⌘J) and Chats; with no model, no bar. A run shows its chat in the floating chat
 * (`assistant.open { chat }`), or folds it back. Handles the window chat's
 * commands (`useChatCommands`), so Chats opens from its button.
 */
export function StatusBarContainer({
  assistantOn,
  chatShown,
}: {
  assistantOn: boolean;
  /** The floating chat shows. */
  chatShown: boolean;
}) {
  if (!assistantOn) return null;
  return <StatusBarLayout end={<AssistantRunsContainer shown={chatShown} />} />;
}

function AssistantRunsContainer({ shown }: { shown: boolean }) {
  const { shortcutFor } = usePlatform();
  const panelKey = useChatPanelKey();
  const chat = useWindowChat();
  const runs = useChatRuns(shown);
  const openMenu = useContextMenu();

  const history = useChatCommands(chat, panelKey);

  // Pressed while its chat shows, the chat folds away.
  const show = (id: string) =>
    void (shown && runs.active === id
      ? runCommand('assistant.minimize', undefined)
      : runCommand('assistant.open', { chat: id }));
  const runMenu = (id: string, at: { x: number; y: number }) =>
    void openMenu(
      [
        commandEntry('assistant.open', () => show(id), { label: 'Show' }),
        ...(runs.runs.find((run) => run.id === id)?.mark === 'answered'
          ? [{ label: 'Mark as seen', run: () => runs.seen(id) }]
          : []),
      ],
      at,
      { label: 'Assistant run' },
    );

  return (
    <ChatRunsPresenter
      runs={runs.runs}
      active={runs.active}
      chatShown={shown}
      onShow={show}
      onRunMenu={runMenu}
      onAssistant={() =>
        void runCommand(
          shown ? 'assistant.minimize' : 'assistant.open',
          undefined,
        )
      }
      assistantShortcut={shortcutFor('assistant.open')}
      historyRef={history.buttonRef}
      historyOpen={history.open}
      onHistory={() => void runCommand('assistant.history', undefined)}
      onSkills={() => void runCommand('nav.skills', undefined)}
    />
  );
}
