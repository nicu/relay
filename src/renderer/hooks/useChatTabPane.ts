import { assistantSetUp } from '../../shared/assistant';
import { useAssistantChat } from './useAssistantChat';
import { runCommand } from './useCommands';
import { useStore } from './useStore';

/**
 * The chat as the side panel's tab (docs/assistant.md › The window's chat):
 * whether the panel's one switch offers `✦ Assistant` (a model set up, the
 * chat's place the tab), whether that pane shows (the chat open), and the
 * switch's two ways: show it (as ⌘J) or go back to the panel's panes
 * (as Esc).
 */
export function useChatTabPane() {
  const assistantOn = assistantSetUp(useStore('app.preferences').assistant);
  const chat = useAssistantChat();
  const offered = assistantOn && chat.place === 'tab';
  return {
    offered,
    shown: offered && chat.open,
    show: () => void runCommand('assistant.toggleSidebar', undefined),
    hide: () => void runCommand('assistant.close', undefined),
  };
}
