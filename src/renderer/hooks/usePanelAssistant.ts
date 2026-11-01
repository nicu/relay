import { useEffect } from 'react';
import type { InboxItem } from '../../shared/data/inbox';
import { hasSwitchedPanel, type PageView } from '../../shared/pages';
import {
  clearChosenChat,
  showSide,
  type AssistantScope,
} from './useAssistantSide';
import { useCommandHandler } from './useCommands';
import {
  requestConversationTab,
  useConversationTab,
} from './useConversationCursor';

/**
 * The side panel's Assistant from outside the panel: an Inbox draft asking
 * for it, and ⌘J or `issue.openConversation` while the panel is hidden.
 */
export function usePanelAssistant({
  page,
  scope,
  inboxItem,
  assistantOn,
  inspectorOpen,
  showInspector,
}: {
  page: PageView;
  scope: AssistantScope | null;
  inboxItem: InboxItem | undefined;
  assistantOn: boolean;
  inspectorOpen: boolean;
  showInspector: () => void;
}) {
  // An Inbox item with an Assistant draft to review shows the side panel's
  // Assistant, once as the cursor lands on it (not each time the Issue side
  // mounts again).
  const reviewKey = inboxItem?.ask?.review ? inboxItem.issue?.key : undefined;
  useEffect(() => {
    if (reviewKey) requestConversationTab(reviewKey);
  }, [inboxItem?.id, reviewKey]);

  // While the panel shows, `SidePanelSwitchContainer` handles these.
  const hidden = !inspectorOpen && hasSwitchedPanel(page) && assistantOn;
  // `issue.openConversation` with the side panel hidden: the panel it opens
  // shows this scope, so it takes the request instead of opening the issue.
  useConversationTab(hidden ? (scope?.key ?? '') : '', () => {
    clearChosenChat(scope?.key);
    showSide('assistant');
  });
  // ⌘J with the side panel hidden: it opens on the Assistant.
  useCommandHandler(
    'assistant.toggleSidebar',
    () => {
      showSide('assistant');
      showInspector();
    },
    hidden,
  );
}
