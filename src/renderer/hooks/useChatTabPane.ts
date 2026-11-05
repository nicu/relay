import { assistantSetUp } from '../../shared/assistant';
import { useAssistantChat } from './useAssistantChat';
import { runCommand } from './useCommands';
import { useStore } from './useStore';

/**
 * The chat as the side panel's tab (docs/assistant.md › The window's chat):
 * whether the panel's one switch offers `✦ Assistant` (a model set up, the
 * chat's place the tab, open: × takes the tab away), whether that pane
 * shows (not behind the panel's own), and the switch's two ways: show it
 * (as ⌘J) or go back to the panel's panes (as Esc), the tab kept.
 */
export function useChatTabPane() {
  const assistantOn = assistantSetUp(useStore('app.preferences').assistant);
  const chat = useAssistantChat();
  const offered = assistantOn && chat.place === 'tab' && chat.open;
  return {
    offered,
    shown: offered && !chat.behind,
    show: () => void runCommand('assistant.toggleSidebar', undefined),
    hide: () => void runCommand('assistant.hideTab', undefined),
  };
}
