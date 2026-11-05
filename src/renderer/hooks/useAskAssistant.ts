import { assistantSetUp } from '../../shared/assistant';
import type { Preferences } from '../../shared/settings';
import type { AskAssistant } from '../presenters/AskAssistantPresenter';
import { useAssistantChat } from './useAssistantChat';
import { runCommand } from './useCommands';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

/**
 * A side panel's ✦: runs `assistant.chatAbout` with what the panel shows
 * (an issue's or an epic's key, `project:PAY`, `rule:id`; null: nothing in
 * particular). Pressed while the chat shows in the side panel (docked or
 * as its tab). None until a model is set up, as every Assistant entry.
 */
export function useAskAssistant(key: string | null): AskAssistant | undefined {
  const { shortcutFor } = usePlatform();
  const prefs = useStore('app.preferences') as Preferences | undefined;
  const chat = useAssistantChat();
  if (!prefs || !assistantSetUp(prefs.assistant)) return undefined;
  return {
    onClick: () => void runCommand('assistant.chatAbout', { key }),
    shortcut: shortcutFor('assistant.chatAbout'),
    pressed:
      chat.open &&
      (chat.place === 'dock' || (chat.place === 'tab' && !chat.behind)),
  };
}
