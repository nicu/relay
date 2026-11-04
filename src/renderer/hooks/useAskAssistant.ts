import { assistantSetUp } from '../../shared/assistant';
import type { Preferences } from '../../shared/settings';
import type { AskAssistant } from '../presenters/AskAssistantPresenter';
import { runCommand } from './useCommands';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

/**
 * A side panel's ✦: runs `assistant.chatAbout` with what the panel shows
 * (an issue's or an epic's key, `project:PAY`, `rule:id`; null: nothing in
 * particular). None until a model is set up, as every Assistant entry.
 */
export function useAskAssistant(key: string | null): AskAssistant | undefined {
  const { shortcutFor } = usePlatform();
  const prefs = useStore('app.preferences') as Preferences | undefined;
  if (!prefs || !assistantSetUp(prefs.assistant)) return undefined;
  return {
    onClick: () => void runCommand('assistant.chatAbout', { key }),
    shortcut: shortcutFor('assistant.chatAbout'),
  };
}
